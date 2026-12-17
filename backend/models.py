"""SQLAlchemy ORM models matching Section 2.8 Conceptual ER Schema & Appendix C Data Dictionary."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Department(Base):
    __tablename__ = "departments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    sla_configs: Mapped[list["SLAConfig"]] = relationship(back_populates="department", cascade="all, delete-orphan")
    complaints: Mapped[list["Complaint"]] = relationship(back_populates="assigned_department")


class SLAConfig(Base):
    __tablename__ = "sla_configs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    department_id: Mapped[int] = mapped_column(ForeignKey("departments.id"), nullable=False, index=True)
    acknowledgment_hours: Mapped[int] = mapped_column(Integer, default=4, nullable=False)
    resolution_hours: Mapped[int] = mapped_column(Integer, nullable=False)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    updated_by: Mapped[str] = mapped_column(String(80), default="system", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    department: Mapped["Department"] = relationship(back_populates="sla_configs")


class Complaint(Base):
    __tablename__ = "complaints"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    complaint_id: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    complaint_uuid: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    complaint_text: Mapped[str] = mapped_column(Text, nullable=False)
    pii_redacted_fields: Mapped[str] = mapped_column(String(128), default="[]", nullable=False)
    area_or_ward: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    source_channel: Mapped[str] = mapped_column(String(40), default="Web Portal", nullable=False)

    # State machine: Received -> Routed -> In Progress -> Resolved
    status: Mapped[str] = mapped_column(String(32), default="Received", nullable=False, index=True)
    # Route state: Auto-Routed, Manual Review, Human-Reviewed
    route_status: Mapped[str] = mapped_column(String(32), default="Manual Review", nullable=False, index=True)

    assigned_department_id: Mapped[Optional[int]] = mapped_column(ForeignKey("departments.id"), nullable=True, index=True)
    sla_config_version: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    sla_deadline: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    assigned_department: Mapped[Optional["Department"]] = relationship(back_populates="complaints")
    routing_decisions: Mapped[list["RoutingDecision"]] = relationship(
        back_populates="complaint",
        cascade="all, delete-orphan",
        order_by="RoutingDecision.created_at",
    )
    status_history: Mapped[list["StatusHistory"]] = relationship(
        back_populates="complaint",
        cascade="all, delete-orphan",
        order_by="StatusHistory.created_at",
    )
    escalations: Mapped[list["Escalation"]] = relationship(
        back_populates="complaint",
        cascade="all, delete-orphan",
        order_by="Escalation.detected_at",
    )


class RoutingDecision(Base):
    __tablename__ = "routing_decisions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    complaint_pk: Mapped[int] = mapped_column(ForeignKey("complaints.id"), nullable=False, index=True)
    model_version: Mapped[str] = mapped_column(String(64), nullable=False)
    predicted_department: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    assigned_department: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    confidence_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    class_scores_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    top_terms_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    threshold_used: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    decision: Mapped[str] = mapped_column(String(32), nullable=False)
    actor_role: Mapped[str] = mapped_column(String(32), nullable=False)
    actor_name: Mapped[str] = mapped_column(String(80), nullable=False)
    reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    complaint: Mapped["Complaint"] = relationship(back_populates="routing_decisions")


class StatusHistory(Base):
    __tablename__ = "status_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    complaint_pk: Mapped[int] = mapped_column(ForeignKey("complaints.id"), nullable=False, index=True)
    old_status: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    new_status: Mapped[str] = mapped_column(String(32), nullable=False)
    actor_role: Mapped[str] = mapped_column(String(32), nullable=False)
    actor_name: Mapped[str] = mapped_column(String(80), nullable=False)
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    complaint: Mapped["Complaint"] = relationship(back_populates="status_history")


class Escalation(Base):
    __tablename__ = "escalations"
    __table_args__ = (
        UniqueConstraint("complaint_pk", "sla_config_version", name="uq_escalation_complaint_sla_version"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    complaint_pk: Mapped[int] = mapped_column(ForeignKey("complaints.id"), nullable=False, index=True)
    department_name: Mapped[str] = mapped_column(String(80), nullable=False)
    sla_config_version: Mapped[int] = mapped_column(Integer, nullable=False)
    sla_deadline: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    detected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    escalation_level: Mapped[str] = mapped_column(String(32), default="L1 Senior Officer", nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="OPEN", nullable=False)
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    complaint: Mapped["Complaint"] = relationship(back_populates="escalations")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    event_type: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    actor_role: Mapped[str] = mapped_column(String(32), nullable=False)
    actor_name: Mapped[str] = mapped_column(String(80), nullable=False)
    target_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    details_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
