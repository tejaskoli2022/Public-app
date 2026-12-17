"""Pydantic request and response schemas for the API."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, Field


class ComplaintSubmitRequest(BaseModel):
    complaint_text: str = Field(..., description="Free-text civic grievance description")
    area_or_ward: Optional[str] = Field(default=None, max_length=64)
    source_channel: str = Field(default="Web Portal", max_length=40)


class ReviewDecisionRequest(BaseModel):
    department_name: str = Field(..., description="Confirmed or corrected department name")
    action: str = Field(default="CONFIRM", description="CONFIRM or OVERRIDE")
    reason: str = Field(default="", max_length=500)


class StatusUpdateRequest(BaseModel):
    new_status: str = Field(..., description="Target status: Received, Routed, In Progress, Resolved")
    note: str = Field(default="", max_length=500)
    reassign_department: Optional[str] = Field(default=None, description="Optional authorized department reassignment")


class SLAUpdateRequest(BaseModel):
    department_name: str
    acknowledgment_hours: int = Field(..., ge=1, le=720)
    resolution_hours: int = Field(..., ge=1, le=2160)


class SLACheckRequest(BaseModel):
    offset_hours: float = Field(default=0.0, ge=0.0, le=2160.0, description="Optional simulated clock offset in hours")


class ModelOutageToggleRequest(BaseModel):
    unavailable: bool


class RoutingDecisionOut(BaseModel):
    id: int
    model_version: str
    predicted_department: Optional[str]
    assigned_department: Optional[str]
    confidence_score: Optional[float]
    class_scores: dict[str, float]
    top_terms: list[dict[str, Any]]
    threshold_used: Optional[float]
    decision: str
    actor_role: str
    actor_name: str
    reason: Optional[str]
    created_at: datetime


class StatusHistoryOut(BaseModel):
    id: int
    old_status: Optional[str]
    new_status: str
    actor_role: str
    actor_name: str
    note: Optional[str]
    created_at: datetime


class EscalationOut(BaseModel):
    id: int
    complaint_id: str
    department_name: str
    sla_config_version: int
    sla_deadline: datetime
    detected_at: datetime
    escalation_level: str
    status: str
    note: Optional[str]


class ComplaintDetailOut(BaseModel):
    complaint_id: str
    complaint_text: str
    pii_redacted_fields: list[str]
    area_or_ward: Optional[str]
    source_channel: str
    status: str
    route_status: str
    assigned_department: Optional[str]
    sla_config_version: Optional[int]
    sla_deadline: Optional[datetime]
    is_escalated: bool
    created_at: datetime
    updated_at: datetime
    resolved_at: Optional[datetime]
    latest_routing: Optional[RoutingDecisionOut]
    routing_decisions: list[RoutingDecisionOut]
    status_history: list[StatusHistoryOut]
    escalations: list[EscalationOut]


class CitizenTrackingOut(BaseModel):
    complaint_id: str
    complaint_text: str
    area_or_ward: Optional[str]
    status: str
    route_status: str
    assigned_department: Optional[str]
    sla_deadline: Optional[datetime]
    is_escalated: bool
    created_at: datetime
    updated_at: datetime
    resolved_at: Optional[datetime]
    status_meanings: dict[str, str]
    status_timeline: list[dict[str, Any]]
