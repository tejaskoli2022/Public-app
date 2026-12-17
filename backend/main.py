"""FastAPI application entrypoint, RBAC enforcement, REST API, and APScheduler SLA daemon."""

from __future__ import annotations

import json
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from backend.database import Base, SessionLocal, engine, get_db
from backend.models import AuditLog, Complaint, Department, Escalation, SLAConfig
from backend.schemas import (
    CitizenTrackingOut,
    ComplaintDetailOut,
    ComplaintSubmitRequest,
    ModelOutageToggleRequest,
    ReviewDecisionRequest,
    SLACheckRequest,
    SLAUpdateRequest,
    StatusUpdateRequest,
)
from backend.seed import ensure_departments_and_slas, seed_demo_complaints_if_empty
from backend.services import (
    load_complaint_or_404,
    log_audit,
    review_complaint,
    run_sla_overdue_check,
    serialize_citizen_tracking,
    serialize_complaint,
    submit_complaint,
    update_complaint_status,
)
from ml.classifier import GrievanceClassifierService

ROOT_DIR = Path(__file__).resolve().parent.parent
ARTIFACT_PATH = ROOT_DIR / "ml" / "artifacts" / "grievance_router_pipeline.joblib"
EVAL_REPORT_PATH = ROOT_DIR / "ml" / "artifacts" / "evaluation_report.json"
TEST_RESULTS_PATH = ROOT_DIR / "tests" / "test_results.json"
FRONTEND_DIST_DIR = ROOT_DIR / "frontend" / "dist"

classifier_service = GrievanceClassifierService(ARTIFACT_PATH)
scheduler = BackgroundScheduler(timezone="UTC")


def _scheduled_sla_job() -> None:
    db = SessionLocal()
    try:
        run_sla_overdue_check(db, actor_role="scheduler", actor_name="apscheduler")
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    if not classifier_service.is_loaded and ARTIFACT_PATH.exists():
        classifier_service.load()
    db = SessionLocal()
    try:
        seed_demo_complaints_if_empty(db, classifier_service)
    finally:
        db.close()

    if not scheduler.running:
        scheduler.add_job(_scheduled_sla_job, "interval", seconds=60, id="sla_overdue_check", replace_existing=True)
        scheduler.start()
    yield
    if scheduler.running:
        scheduler.shutdown(wait=False)


app = FastAPI(
    title="Public Grievance Auto-Routing System API",
    description="End-to-end NLP department routing, confidence-based manual review, and SLA escalation system.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def require_roles(allowed_roles: set[str]):
    """Enforce role-based access control and audit-log denied attempts (TC-09)."""
    def _dep(
        db: Session = Depends(get_db),
        x_role: str = Header(default="citizen", alias="X-Role"),
        x_actor: str = Header(default="anonymous", alias="X-Actor"),
    ) -> tuple[str, str]:
        role = x_role.strip().lower()
        actor = x_actor.strip() or role
        if role not in allowed_roles:
            log_audit(
                db,
                event_type="ACCESS_DENIED",
                actor_role=role,
                actor_name=actor,
                target_id=None,
                details={"required_roles": sorted(allowed_roles)},
            )
            db.commit()
            raise HTTPException(
                status_code=403,
                detail=f"Role '{role}' is not authorized for this operation. Required: {sorted(allowed_roles)}.",
            )
        return role, actor

    return _dep


# --- System & Reference Endpoints ---

@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "model_loaded": classifier_service.is_loaded,
        "model_version": classifier_service.model_version,
        "model_simulated_unavailable": classifier_service.simulated_unavailable,
        "scheduler_running": scheduler.running,
    }


@app.get("/api/system/info")
def system_info():
    return {
        "project_title": "Public Grievance Auto-Routing System",
        "team": "Team 11 (Sohail Shaikh, Tejas Koli, Shadab Shaikh)",
        "model_loaded": classifier_service.is_loaded,
        "model_name": classifier_service.model_name,
        "model_version": classifier_service.model_version,
        "confidence_threshold": classifier_service.default_threshold,
        "model_simulated_unavailable": classifier_service.simulated_unavailable,
        "departments": [
            "Roads",
            "Water Supply",
            "Electricity",
            "Sanitation",
            "Drainage",
            "Public Health",
            "Others",
        ],
        "wards": [f"Ward {i:02d}" for i in range(1, 13)],
        "disclaimer": (
            "Standalone academic demonstrator with configurable SLA rules and curated benchmark dataset. "
            "Not integrated with live CPGRAMS or municipal portals."
        ),
    }


@app.get("/api/departments")
def list_departments(db: Session = Depends(get_db)):
    ensure_departments_and_slas(db)
    depts = db.scalars(select(Department).where(Department.active.is_(True)).order_by(Department.id)).all()
    output = []
    for d in depts:
        sla = db.scalar(
            select(SLAConfig)
            .where(SLAConfig.department_id == d.id, SLAConfig.is_active.is_(True))
            .order_by(SLAConfig.version.desc())
        )
        output.append(
            {
                "id": d.id,
                "name": d.name,
                "description": d.description,
                "acknowledgment_hours": sla.acknowledgment_hours if sla else None,
                "resolution_hours": sla.resolution_hours if sla else None,
                "sla_version": sla.version if sla else None,
            }
        )
    return output


# --- Citizen Portal Endpoints ---

@app.post("/api/complaints", response_model=ComplaintDetailOut, status_code=201)
def create_complaint(
    payload: ComplaintSubmitRequest,
    db: Session = Depends(get_db),
    x_role: str = Header(default="citizen", alias="X-Role"),
    x_actor: str = Header(default="citizen-portal", alias="X-Actor"),
):
    ensure_departments_and_slas(db)
    complaint = submit_complaint(
        db=db,
        classifier=classifier_service,
        complaint_text=payload.complaint_text,
        area_or_ward=payload.area_or_ward,
        source_channel=payload.source_channel,
        actor_role=x_role.strip().lower() or "citizen",
        actor_name=x_actor.strip() or "citizen-portal",
    )
    return serialize_complaint(complaint)


@app.get("/api/complaints/{complaint_id}/track", response_model=CitizenTrackingOut)
def track_complaint(complaint_id: str, db: Session = Depends(get_db)):
    complaint = load_complaint_or_404(db, complaint_id.strip().upper())
    return serialize_citizen_tracking(complaint)


# --- Operator & Department Staff Endpoints ---

@app.get("/api/complaints", response_model=list[ComplaintDetailOut])
def list_complaints(
    department: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    route_status: Optional[str] = Query(default=None),
    area_or_ward: Optional[str] = Query(default=None),
    escalated_only: bool = Query(default=False),
    db: Session = Depends(get_db),
    _auth: tuple[str, str] = Depends(require_roles({"operator", "department_staff", "admin"})),
):
    stmt = (
        select(Complaint)
        .options(
            joinedload(Complaint.assigned_department),
            joinedload(Complaint.routing_decisions),
            joinedload(Complaint.status_history),
            joinedload(Complaint.escalations),
        )
        .order_by(Complaint.created_at.desc())
    )
    complaints = db.scalars(stmt).unique().all()

    results = []
    for c in complaints:
        dept_name = c.assigned_department.name if c.assigned_department else None
        if department and dept_name != department:
            continue
        if status and c.status != status:
            continue
        if route_status and c.route_status != route_status:
            continue
        if area_or_ward and c.area_or_ward != area_or_ward:
            continue
        if escalated_only and len(c.escalations) == 0:
            continue
        results.append(serialize_complaint(c))
    return results


@app.get("/api/review-queue", response_model=list[ComplaintDetailOut])
def list_review_queue(
    db: Session = Depends(get_db),
    _auth: tuple[str, str] = Depends(require_roles({"operator", "admin"})),
):
    complaints = db.scalars(
        select(Complaint)
        .options(
            joinedload(Complaint.assigned_department),
            joinedload(Complaint.routing_decisions),
            joinedload(Complaint.status_history),
            joinedload(Complaint.escalations),
        )
        .where(Complaint.route_status == "Manual Review")
        .order_by(Complaint.created_at.asc())
    ).unique().all()
    return [serialize_complaint(c) for c in complaints]


@app.get("/api/complaints/{complaint_id}", response_model=ComplaintDetailOut)
def get_complaint_detail(
    complaint_id: str,
    db: Session = Depends(get_db),
    _auth: tuple[str, str] = Depends(require_roles({"operator", "department_staff", "admin"})),
):
    complaint = load_complaint_or_404(db, complaint_id.strip().upper())
    return serialize_complaint(complaint)


@app.post("/api/complaints/{complaint_id}/review", response_model=ComplaintDetailOut)
def post_review_decision(
    complaint_id: str,
    payload: ReviewDecisionRequest,
    db: Session = Depends(get_db),
    auth: tuple[str, str] = Depends(require_roles({"operator", "admin"})),
):
    role, actor = auth
    complaint = review_complaint(
        db=db,
        complaint_id=complaint_id.strip().upper(),
        department_name=payload.department_name,
        action=payload.action,
        reason=payload.reason,
        actor_role=role,
        actor_name=actor,
    )
    return serialize_complaint(complaint)


@app.post("/api/complaints/{complaint_id}/status", response_model=ComplaintDetailOut)
def post_status_update(
    complaint_id: str,
    payload: StatusUpdateRequest,
    db: Session = Depends(get_db),
    auth: tuple[str, str] = Depends(require_roles({"department_staff", "operator", "admin"})),
):
    role, actor = auth
    complaint = update_complaint_status(
        db=db,
        complaint_id=complaint_id.strip().upper(),
        new_status=payload.new_status,
        note=payload.note,
        reassign_department=payload.reassign_department,
        actor_role=role,
        actor_name=actor,
    )
    return serialize_complaint(complaint)


# --- Admin SLA, Escalation, Analytics & System Control Endpoints ---

@app.get("/api/admin/sla")
def get_sla_configs(
    db: Session = Depends(get_db),
    _auth: tuple[str, str] = Depends(require_roles({"admin", "operator"})),
):
    ensure_departments_and_slas(db)
    rows = db.scalars(
        select(SLAConfig)
        .options(joinedload(SLAConfig.department))
        .where(SLAConfig.is_active.is_(True))
        .order_by(SLAConfig.department_id)
    ).all()
    return [
        {
            "department_id": r.department_id,
            "department_name": r.department.name,
            "acknowledgment_hours": r.acknowledgment_hours,
            "resolution_hours": r.resolution_hours,
            "version": r.version,
            "updated_by": r.updated_by,
            "updated_at": r.updated_at,
        }
        for r in rows
    ]


@app.put("/api/admin/sla")
def update_sla_config(
    payload: SLAUpdateRequest,
    db: Session = Depends(get_db),
    auth: tuple[str, str] = Depends(require_roles({"admin"})),
):
    role, actor = auth
    dept = db.scalar(select(Department).where(Department.name == payload.department_name))
    if not dept:
        raise HTTPException(status_code=404, detail=f"Department '{payload.department_name}' not found.")

    current = db.scalar(
        select(SLAConfig)
        .where(SLAConfig.department_id == dept.id, SLAConfig.is_active.is_(True))
        .order_by(SLAConfig.version.desc())
    )
    next_version = (current.version + 1) if current else 1
    if current:
        current.is_active = False

    new_rule = SLAConfig(
        department_id=dept.id,
        acknowledgment_hours=payload.acknowledgment_hours,
        resolution_hours=payload.resolution_hours,
        version=next_version,
        is_active=True,
        updated_by=actor,
    )
    db.add(new_rule)
    log_audit(
        db,
        event_type="SLA_CONFIG_UPDATED",
        actor_role=role,
        actor_name=actor,
        target_id=dept.name,
        details={
            "acknowledgment_hours": payload.acknowledgment_hours,
            "resolution_hours": payload.resolution_hours,
            "new_version": next_version,
        },
    )
    db.commit()
    return {
        "department_name": dept.name,
        "acknowledgment_hours": new_rule.acknowledgment_hours,
        "resolution_hours": new_rule.resolution_hours,
        "version": new_rule.version,
        "updated_by": new_rule.updated_by,
        "updated_at": new_rule.updated_at,
    }


@app.post("/api/admin/sla/run-check")
def trigger_sla_check(
    payload: Optional[SLACheckRequest] = None,
    db: Session = Depends(get_db),
    auth: tuple[str, str] = Depends(require_roles({"admin"})),
):
    role, actor = auth
    offset_hours = payload.offset_hours if payload else 0.0
    check_time = datetime.now(timezone.utc) + timedelta(hours=offset_hours)
    result = run_sla_overdue_check(db, now=check_time, actor_role=role, actor_name=actor)
    result["simulated_offset_hours"] = offset_hours
    return result


@app.get("/api/admin/escalations")
def list_escalations(
    db: Session = Depends(get_db),
    _auth: tuple[str, str] = Depends(require_roles({"admin", "operator", "department_staff"})),
):
    rows = db.scalars(
        select(Escalation)
        .options(joinedload(Escalation.complaint))
        .order_by(Escalation.detected_at.desc())
    ).all()
    return [
        {
            "id": e.id,
            "complaint_id": e.complaint.complaint_id,
            "complaint_status": e.complaint.status,
            "area_or_ward": e.complaint.area_or_ward,
            "department_name": e.department_name,
            "sla_config_version": e.sla_config_version,
            "sla_deadline": e.sla_deadline,
            "detected_at": e.detected_at,
            "escalation_level": e.escalation_level,
            "status": e.status,
            "note": e.note,
        }
        for e in rows
    ]


@app.post("/api/admin/escalations/{escalation_id}/acknowledge")
def acknowledge_escalation(
    escalation_id: int,
    db: Session = Depends(get_db),
    auth: tuple[str, str] = Depends(require_roles({"admin"})),
):
    role, actor = auth
    esc = db.scalar(select(Escalation).where(Escalation.id == escalation_id))
    if not esc:
        raise HTTPException(status_code=404, detail="Escalation event not found.")
    esc.status = "ACKNOWLEDGED"
    log_audit(
        db,
        event_type="ESCALATION_ACKNOWLEDGED",
        actor_role=role,
        actor_name=actor,
        target_id=str(escalation_id),
        details={"department": esc.department_name},
    )
    db.commit()
    return {"id": esc.id, "status": esc.status}


@app.post("/api/admin/model/outage")
def toggle_model_outage(
    payload: ModelOutageToggleRequest,
    db: Session = Depends(get_db),
    auth: tuple[str, str] = Depends(require_roles({"admin"})),
):
    role, actor = auth
    classifier_service.simulated_unavailable = payload.unavailable
    log_audit(
        db,
        event_type="MODEL_OUTAGE_TOGGLED",
        actor_role=role,
        actor_name=actor,
        target_id="classifier-service",
        details={"simulated_unavailable": payload.unavailable},
    )
    db.commit()
    return {"model_simulated_unavailable": classifier_service.simulated_unavailable}


@app.get("/api/admin/audit-logs")
def get_audit_logs(
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _auth: tuple[str, str] = Depends(require_roles({"admin"})),
):
    logs = db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit)).all()
    return [
        {
            "id": l.id,
            "event_type": l.event_type,
            "actor_role": l.actor_role,
            "actor_name": l.actor_name,
            "target_id": l.target_id,
            "details": json.loads(l.details_json or "{}"),
            "created_at": l.created_at,
        }
        for l in logs
    ]


@app.get("/api/admin/analytics")
def get_analytics(
    db: Session = Depends(get_db),
    _auth: tuple[str, str] = Depends(require_roles({"admin", "operator", "department_staff"})),
):
    complaints = db.scalars(
        select(Complaint).options(
            joinedload(Complaint.assigned_department),
            joinedload(Complaint.escalations),
            joinedload(Complaint.routing_decisions),
        )
    ).unique().all()

    total = len(complaints)
    by_status: dict[str, int] = {"Received": 0, "Routed": 0, "In Progress": 0, "Resolved": 0}
    by_route_status: dict[str, int] = {"Auto-Routed": 0, "Manual Review": 0, "Human-Reviewed": 0}
    by_department: dict[str, int] = {}
    by_ward: dict[str, int] = {}
    escalated_count = 0
    human_overridden_count = 0

    for c in complaints:
        by_status[c.status] = by_status.get(c.status, 0) + 1
        by_route_status[c.route_status] = by_route_status.get(c.route_status, 0) + 1
        dept = c.assigned_department.name if c.assigned_department else "Unassigned (Manual Review)"
        by_department[dept] = by_department.get(dept, 0) + 1
        ward = c.area_or_ward or "Unspecified"
        by_ward[ward] = by_ward.get(ward, 0) + 1
        if len(c.escalations) > 0:
            escalated_count += 1
        if any(d.decision == "HUMAN_OVERRIDDEN" for d in c.routing_decisions):
            human_overridden_count += 1

    return {
        "total_complaints": total,
        "auto_routed_count": by_route_status.get("Auto-Routed", 0),
        "manual_review_pending": by_route_status.get("Manual Review", 0),
        "human_reviewed_count": by_route_status.get("Human-Reviewed", 0),
        "human_overridden_count": human_overridden_count,
        "escalated_cases_count": escalated_count,
        "resolved_count": by_status.get("Resolved", 0),
        "by_status": by_status,
        "by_route_status": by_route_status,
        "by_department": by_department,
        "by_ward": dict(sorted(by_ward.items())),
    }


@app.get("/api/admin/export-summary")
def export_aggregate_summary(
    db: Session = Depends(get_db),
    auth: tuple[str, str] = Depends(require_roles({"admin"})),
):
    """FR-17: Export aggregate evaluation and operational counts without personal identifiers."""
    analytics = get_analytics(db=db, _auth=auth)
    eval_report = {}
    if EVAL_REPORT_PATH.exists():
        eval_report = json.loads(EVAL_REPORT_PATH.read_text(encoding="utf-8"))
    return {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "pii_included": False,
        "operational_aggregates": analytics,
        "ml_evaluation_summary": eval_report.get("selected_model", {}),
        "model_comparison": eval_report.get("model_comparison", []),
    }


# --- Evaluation Lab Endpoints (Read-Only Academic Evidence) ---

@app.get("/api/evaluation/report")
def get_evaluation_report():
    if not EVAL_REPORT_PATH.exists():
        raise HTTPException(status_code=404, detail="Evaluation report has not been generated yet.")
    return json.loads(EVAL_REPORT_PATH.read_text(encoding="utf-8"))


@app.get("/api/evaluation/test-matrix")
def get_test_matrix_results():
    if not TEST_RESULTS_PATH.exists():
        return {"status": "not_run_yet", "cases": []}
    return json.loads(TEST_RESULTS_PATH.read_text(encoding="utf-8"))


# --- Serve built React frontend if present ---
if FRONTEND_DIST_DIR.exists():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found.")
        candidate = FRONTEND_DIST_DIR / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST_DIR / "index.html")
