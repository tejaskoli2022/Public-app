"""Core business logic for routing, human review, status transitions, and idempotent SLA escalation."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from backend.models import (
    AuditLog,
    Complaint,
    Department,
    Escalation,
    RoutingDecision,
    SLAConfig,
    StatusHistory,
)
from ml.classifier import GrievanceClassifierService, ModelUnavailableError
from ml.preprocess import redact_pii, validate_complaint_text

VALID_STATUSES = ["Received", "Routed", "In Progress", "Resolved"]

ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "Received": {"Routed", "In Progress", "Resolved"},
    "Routed": {"In Progress", "Resolved", "Routed"},
    "In Progress": {"Resolved", "Routed", "In Progress"},
    "Resolved": {"In Progress"},
}

STATUS_MEANINGS: dict[str, str] = {
    "Received": "Complaint logged and validated; awaiting automated routing or intake review.",
    "Routed": "Assigned to the responsible municipal department with an active SLA clock.",
    "In Progress": "Department field or office staff are actively working on the grievance.",
    "Resolved": "Department has marked the grievance response complete.",
}


def ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _next_complaint_ref(db: Session) -> str:
    max_id = db.scalar(select(func.max(Complaint.id))) or 0
    year = datetime.now(timezone.utc).year
    return f"GRV-{year}-{max_id + 1:04d}"


def log_audit(
    db: Session,
    event_type: str,
    actor_role: str,
    actor_name: str,
    target_id: Optional[str] = None,
    details: Optional[dict[str, Any]] = None,
) -> AuditLog:
    entry = AuditLog(
        event_type=event_type,
        actor_role=actor_role,
        actor_name=actor_name,
        target_id=target_id,
        details_json=json.dumps(details or {}),
    )
    db.add(entry)
    return entry


def get_active_sla(db: Session, department_id: int) -> Optional[SLAConfig]:
    return db.scalar(
        select(SLAConfig)
        .where(SLAConfig.department_id == department_id, SLAConfig.is_active.is_(True))
        .order_by(SLAConfig.version.desc())
    )


def serialize_complaint(complaint: Complaint) -> dict[str, Any]:
    dept_name = complaint.assigned_department.name if complaint.assigned_department else None
    decisions = []
    for d in complaint.routing_decisions:
        decisions.append(
            {
                "id": d.id,
                "model_version": d.model_version,
                "predicted_department": d.predicted_department,
                "assigned_department": d.assigned_department,
                "confidence_score": d.confidence_score,
                "class_scores": json.loads(d.class_scores_json or "{}"),
                "top_terms": json.loads(d.top_terms_json or "[]"),
                "threshold_used": d.threshold_used,
                "decision": d.decision,
                "actor_role": d.actor_role,
                "actor_name": d.actor_name,
                "reason": d.reason,
                "created_at": ensure_utc(d.created_at),
            }
        )

    history = [
        {
            "id": h.id,
            "old_status": h.old_status,
            "new_status": h.new_status,
            "actor_role": h.actor_role,
            "actor_name": h.actor_name,
            "note": h.note,
            "created_at": ensure_utc(h.created_at),
        }
        for h in complaint.status_history
    ]

    escalations = [
        {
            "id": e.id,
            "complaint_id": complaint.complaint_id,
            "department_name": e.department_name,
            "sla_config_version": e.sla_config_version,
            "sla_deadline": ensure_utc(e.sla_deadline),
            "detected_at": ensure_utc(e.detected_at),
            "escalation_level": e.escalation_level,
            "status": e.status,
            "note": e.note,
        }
        for e in complaint.escalations
    ]

    return {
        "complaint_id": complaint.complaint_id,
        "complaint_text": complaint.complaint_text,
        "pii_redacted_fields": json.loads(complaint.pii_redacted_fields or "[]"),
        "area_or_ward": complaint.area_or_ward,
        "source_channel": complaint.source_channel,
        "status": complaint.status,
        "route_status": complaint.route_status,
        "assigned_department": dept_name,
        "sla_config_version": complaint.sla_config_version,
        "sla_deadline": ensure_utc(complaint.sla_deadline),
        "is_escalated": len(escalations) > 0,
        "created_at": ensure_utc(complaint.created_at),
        "updated_at": ensure_utc(complaint.updated_at),
        "resolved_at": ensure_utc(complaint.resolved_at),
        "latest_routing": decisions[-1] if decisions else None,
        "routing_decisions": decisions,
        "status_history": history,
        "escalations": escalations,
    }


def serialize_citizen_tracking(complaint: Complaint) -> dict[str, Any]:
    """Citizen-safe tracking projection: excludes internal reviewer rationales and admin logs."""
    dept_name = complaint.assigned_department.name if complaint.assigned_department else None
    timeline = [
        {
            "status": h.new_status,
            "timestamp": ensure_utc(h.created_at),
            "summary": (
                f"Status moved to {h.new_status}"
                if h.old_status
                else "Complaint received and reference ID issued"
            ),
        }
        for h in complaint.status_history
    ]
    return {
        "complaint_id": complaint.complaint_id,
        "complaint_text": complaint.complaint_text,
        "area_or_ward": complaint.area_or_ward,
        "status": complaint.status,
        "route_status": complaint.route_status,
        "assigned_department": dept_name,
        "sla_deadline": ensure_utc(complaint.sla_deadline),
        "is_escalated": len(complaint.escalations) > 0,
        "created_at": ensure_utc(complaint.created_at),
        "updated_at": ensure_utc(complaint.updated_at),
        "resolved_at": ensure_utc(complaint.resolved_at),
        "status_meanings": STATUS_MEANINGS,
        "status_timeline": timeline,
    }


def load_complaint_or_404(db: Session, complaint_id: str) -> Complaint:
    complaint = db.scalar(
        select(Complaint)
        .options(
            joinedload(Complaint.assigned_department),
            joinedload(Complaint.routing_decisions),
            joinedload(Complaint.status_history),
            joinedload(Complaint.escalations),
        )
        .where(Complaint.complaint_id == complaint_id)
    )
    if not complaint:
        raise HTTPException(status_code=404, detail=f"Complaint '{complaint_id}' not found.")
    return complaint


def submit_complaint(
    db: Session,
    classifier: GrievanceClassifierService,
    complaint_text: str,
    area_or_ward: Optional[str],
    source_channel: str,
    actor_role: str = "citizen",
    actor_name: str = "citizen-portal",
    created_at_override: Optional[datetime] = None,
) -> Complaint:
    valid, err = validate_complaint_text(complaint_text)
    if not valid:
        raise HTTPException(status_code=422, detail=err)

    redacted_text, redactions = redact_pii(complaint_text.strip())
    now = ensure_utc(created_at_override) or datetime.now(timezone.utc)
    ref_id = _next_complaint_ref(db)

    complaint = Complaint(
        complaint_id=ref_id,
        complaint_uuid=str(uuid.uuid4()),
        complaint_text=redacted_text,
        pii_redacted_fields=json.dumps(redactions),
        area_or_ward=area_or_ward.strip() if area_or_ward else None,
        source_channel=source_channel or "Web Portal",
        status="Received",
        route_status="Manual Review",
        created_at=now,
        updated_at=now,
    )
    db.add(complaint)
    db.flush()

    db.add(
        StatusHistory(
            complaint_pk=complaint.id,
            old_status=None,
            new_status="Received",
            actor_role=actor_role,
            actor_name=actor_name,
            note="Complaint submitted and validated.",
            created_at=now,
        )
    )

    try:
        pred = classifier.predict(redacted_text)
        if pred.route_decision == "AUTO_ROUTED":
            dept = db.scalar(select(Department).where(Department.name == pred.predicted_department, Department.active.is_(True)))
            if dept is None:
                raise ModelUnavailableError(f"Predicted department '{pred.predicted_department}' not active.")

            sla = get_active_sla(db, dept.id)
            complaint.assigned_department_id = dept.id
            complaint.route_status = "Auto-Routed"
            complaint.status = "Routed"
            if sla:
                complaint.sla_config_version = sla.version
                complaint.sla_deadline = now + timedelta(hours=sla.resolution_hours)

            db.add(
                RoutingDecision(
                    complaint_pk=complaint.id,
                    model_version=pred.model_version,
                    predicted_department=pred.predicted_department,
                    assigned_department=dept.name,
                    confidence_score=pred.confidence_score,
                    class_scores_json=json.dumps(pred.class_scores),
                    top_terms_json=json.dumps(pred.top_terms),
                    threshold_used=pred.threshold_used,
                    decision="AUTO_ROUTED",
                    actor_role="model",
                    actor_name=pred.model_name,
                    reason=f"Confidence {pred.confidence_score:.1%} >= threshold {pred.threshold_used:.1%}.",
                    created_at=now,
                )
            )
            db.add(
                StatusHistory(
                    complaint_pk=complaint.id,
                    old_status="Received",
                    new_status="Routed",
                    actor_role="model",
                    actor_name=pred.model_name,
                    note=f"Auto-routed to {dept.name} (confidence {pred.confidence_score:.1%}).",
                    created_at=now + timedelta(seconds=1),
                )
            )
        else:
            complaint.route_status = "Manual Review"
            db.add(
                RoutingDecision(
                    complaint_pk=complaint.id,
                    model_version=pred.model_version,
                    predicted_department=pred.predicted_department,
                    assigned_department=None,
                    confidence_score=pred.confidence_score,
                    class_scores_json=json.dumps(pred.class_scores),
                    top_terms_json=json.dumps(pred.top_terms),
                    threshold_used=pred.threshold_used,
                    decision="MANUAL_REVIEW",
                    actor_role="model",
                    actor_name=pred.model_name,
                    reason=f"Confidence {pred.confidence_score:.1%} < threshold {pred.threshold_used:.1%}; deferred to human review.",
                    created_at=now,
                )
            )
    except ModelUnavailableError as exc:
        complaint.route_status = "Manual Review"
        db.add(
            RoutingDecision(
                complaint_pk=complaint.id,
                model_version=classifier.model_version,
                predicted_department=None,
                assigned_department=None,
                confidence_score=None,
                class_scores_json="{}",
                top_terms_json="[]",
                threshold_used=classifier.default_threshold,
                decision="FALLBACK_UNAVAILABLE",
                actor_role="system",
                actor_name="fallback-guard",
                reason=str(exc),
                created_at=now,
            )
        )
        log_audit(
            db,
            event_type="MODEL_FALLBACK",
            actor_role="system",
            actor_name="classifier-guard",
            target_id=complaint.complaint_id,
            details={"reason": str(exc)},
        )

    db.commit()
    db.expire_all()
    return load_complaint_or_404(db, complaint.complaint_id)


def review_complaint(
    db: Session,
    complaint_id: str,
    department_name: str,
    action: str,
    reason: str,
    actor_role: str,
    actor_name: str,
) -> Complaint:
    complaint = load_complaint_or_404(db, complaint_id)
    dept = db.scalar(select(Department).where(Department.name == department_name, Department.active.is_(True)))
    if not dept:
        raise HTTPException(status_code=404, detail=f"Department '{department_name}' not found.")

    normalized_action = action.upper().strip()
    if normalized_action not in {"CONFIRM", "OVERRIDE"}:
        raise HTTPException(status_code=422, detail="Review action must be CONFIRM or OVERRIDE.")

    latest_ml = next(
        (d for d in reversed(complaint.routing_decisions) if d.predicted_department is not None),
        None,
    )
    is_override = normalized_action == "OVERRIDE" or (
        latest_ml is not None and latest_ml.predicted_department != dept.name
    )
    if is_override and not reason.strip():
        raise HTTPException(status_code=422, detail="A concise reason is required when overriding the model suggestion.")

    now = datetime.now(timezone.utc)
    sla = get_active_sla(db, dept.id)

    complaint.assigned_department_id = dept.id
    complaint.route_status = "Human-Reviewed"
    if sla:
        complaint.sla_config_version = sla.version
        complaint.sla_deadline = now + timedelta(hours=sla.resolution_hours)
    complaint.updated_at = now

    decision_label = "HUMAN_OVERRIDDEN" if is_override else "HUMAN_CONFIRMED"
    db.add(
        RoutingDecision(
            complaint_pk=complaint.id,
            model_version=latest_ml.model_version if latest_ml else "manual",
            predicted_department=latest_ml.predicted_department if latest_ml else None,
            assigned_department=dept.name,
            confidence_score=latest_ml.confidence_score if latest_ml else None,
            class_scores_json=latest_ml.class_scores_json if latest_ml else "{}",
            top_terms_json=latest_ml.top_terms_json if latest_ml else "[]",
            threshold_used=latest_ml.threshold_used if latest_ml else None,
            decision=decision_label,
            actor_role=actor_role,
            actor_name=actor_name,
            reason=reason.strip() or f"Confirmed assignment to {dept.name}.",
            created_at=now,
        )
    )

    if complaint.status == "Received":
        complaint.status = "Routed"
        db.add(
            StatusHistory(
                complaint_pk=complaint.id,
                old_status="Received",
                new_status="Routed",
                actor_role=actor_role,
                actor_name=actor_name,
                note=f"Manual review assigned to {dept.name}. {reason.strip()}".strip(),
                created_at=now,
            )
        )
    else:
        db.add(
            StatusHistory(
                complaint_pk=complaint.id,
                old_status=complaint.status,
                new_status=complaint.status,
                actor_role=actor_role,
                actor_name=actor_name,
                note=f"Route updated to {dept.name}. {reason.strip()}".strip(),
                created_at=now,
            )
        )

    log_audit(
        db,
        event_type=decision_label,
        actor_role=actor_role,
        actor_name=actor_name,
        target_id=complaint.complaint_id,
        details={
            "previous_prediction": latest_ml.predicted_department if latest_ml else None,
            "assigned_department": dept.name,
            "reason": reason.strip(),
        },
    )
    db.commit()
    db.expire_all()
    return load_complaint_or_404(db, complaint.complaint_id)


def update_complaint_status(
    db: Session,
    complaint_id: str,
    new_status: str,
    note: str,
    reassign_department: Optional[str],
    actor_role: str,
    actor_name: str,
) -> Complaint:
    complaint = load_complaint_or_404(db, complaint_id)
    if new_status not in VALID_STATUSES:
        raise HTTPException(status_code=422, detail=f"Invalid status '{new_status}'. Valid: {VALID_STATUSES}")

    old_status = complaint.status
    if new_status not in ALLOWED_TRANSITIONS.get(old_status, set()):
        raise HTTPException(
            status_code=422,
            detail=f"Transition from '{old_status}' to '{new_status}' is not allowed.",
        )

    now = datetime.now(timezone.utc)
    note_parts: list[str] = []
    if note.strip():
        note_parts.append(note.strip())

    if reassign_department:
        dept = db.scalar(select(Department).where(Department.name == reassign_department, Department.active.is_(True)))
        if not dept:
            raise HTTPException(status_code=404, detail=f"Department '{reassign_department}' not found.")
        old_dept = complaint.assigned_department.name if complaint.assigned_department else "Unassigned"
        sla = get_active_sla(db, dept.id)
        complaint.assigned_department_id = dept.id
        complaint.route_status = "Human-Reviewed"
        if sla:
            complaint.sla_config_version = sla.version
            complaint.sla_deadline = now + timedelta(hours=sla.resolution_hours)
        latest_ml = next((d for d in reversed(complaint.routing_decisions) if d.predicted_department), None)
        db.add(
            RoutingDecision(
                complaint_pk=complaint.id,
                model_version=latest_ml.model_version if latest_ml else "manual",
                predicted_department=latest_ml.predicted_department if latest_ml else None,
                assigned_department=dept.name,
                confidence_score=latest_ml.confidence_score if latest_ml else None,
                class_scores_json="{}",
                top_terms_json="[]",
                threshold_used=latest_ml.threshold_used if latest_ml else None,
                decision="HUMAN_OVERRIDDEN",
                actor_role=actor_role,
                actor_name=actor_name,
                reason=f"Reassigned from {old_dept} to {dept.name}. {note.strip()}".strip(),
                created_at=now,
            )
        )
        note_parts.append(f"Reassigned from {old_dept} to {dept.name}.")

    complaint.status = new_status
    complaint.updated_at = now
    if new_status == "Resolved":
        complaint.resolved_at = now
    elif old_status == "Resolved" and new_status != "Resolved":
        complaint.resolved_at = None

    db.add(
        StatusHistory(
            complaint_pk=complaint.id,
            old_status=old_status,
            new_status=new_status,
            actor_role=actor_role,
            actor_name=actor_name,
            note=" ".join(note_parts) if note_parts else f"Status updated to {new_status}.",
            created_at=now,
        )
    )

    log_audit(
        db,
        event_type="STATUS_UPDATED",
        actor_role=actor_role,
        actor_name=actor_name,
        target_id=complaint.complaint_id,
        details={"old_status": old_status, "new_status": new_status, "reassign_department": reassign_department},
    )
    db.commit()
    db.expire_all()
    return load_complaint_or_404(db, complaint.complaint_id)


def run_sla_overdue_check(
    db: Session,
    now: Optional[datetime] = None,
    actor_role: str = "scheduler",
    actor_name: str = "apscheduler",
) -> dict[str, Any]:
    """Idempotent SLA overdue check (Appendix E.3, TC-06, TC-07, TC-08, TC-10)."""
    check_time = ensure_utc(now) or datetime.now(timezone.utc)

    open_complaints = db.scalars(
        select(Complaint)
        .options(joinedload(Complaint.assigned_department), joinedload(Complaint.escalations))
        .where(
            Complaint.status != "Resolved",
            Complaint.sla_deadline.is_not(None),
            Complaint.assigned_department_id.is_not(None),
        )
    ).unique().all()

    created_ids: list[str] = []
    skipped_existing = 0

    for comp in open_complaints:
        deadline = ensure_utc(comp.sla_deadline)
        if deadline is None or check_time <= deadline:
            continue

        sla_ver = comp.sla_config_version or 1
        already_exists = any(e.sla_config_version == sla_ver for e in comp.escalations)
        if already_exists:
            skipped_existing += 1
            continue

        dept_name = comp.assigned_department.name if comp.assigned_department else "Unknown"
        esc = Escalation(
            complaint_pk=comp.id,
            department_name=dept_name,
            sla_config_version=sla_ver,
            sla_deadline=deadline,
            detected_at=check_time,
            escalation_level="L1 Senior Officer",
            status="OPEN",
            note=f"Open case exceeded SLA deadline ({deadline.isoformat()}) under rule v{sla_ver}.",
        )
        db.add(esc)
        created_ids.append(comp.complaint_id)
        log_audit(
            db,
            event_type="SLA_ESCALATED",
            actor_role=actor_role,
            actor_name=actor_name,
            target_id=comp.complaint_id,
            details={
                "department": dept_name,
                "sla_config_version": sla_ver,
                "sla_deadline": deadline.isoformat(),
                "detected_at": check_time.isoformat(),
            },
        )

    db.commit()
    return {
        "checked_at": check_time.isoformat(),
        "evaluated_open_cases": len(open_complaints),
        "new_escalations_created": len(created_ids),
        "already_escalated_skipped": skipped_existing,
        "escalated_complaint_ids": created_ids,
    }
