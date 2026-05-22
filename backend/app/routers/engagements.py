"""AuditLens AI — Engagement management router (UC-01 base)."""
from __future__ import annotations

import uuid
from datetime import date
from typing import Annotated, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user, require_auditor
from app.models.engagement import Engagement, EngagementStatus
from app.models.user import User
from app.services.audit_trail import log_event

router = APIRouter(prefix="/engagements", tags=["Engagements"])


# ── Schemas ──────────────────────────────────────────────────────────────────

class EngagementCreate(BaseModel):
    client_name: str = Field(min_length=1, max_length=300)
    client_industry: str = Field(default="", max_length=100)
    fiscal_year_end: date
    engagement_type: str = Field(default="Financial Audit", max_length=100)
    materiality_threshold: float = Field(ge=0)
    performance_materiality: float = Field(ge=0)
    pcaob_compliant: bool = True
    description: Optional[str] = None


class EngagementUpdate(BaseModel):
    client_name: Optional[str] = Field(None, max_length=300)
    status: Optional[EngagementStatus] = None
    materiality_threshold: Optional[float] = Field(None, ge=0)
    performance_materiality: Optional[float] = Field(None, ge=0)
    description: Optional[str] = None


class EngagementResponse(BaseModel):
    id: uuid.UUID
    client_name: str
    client_industry: str
    fiscal_year_end: date
    engagement_type: str
    status: str
    materiality_threshold: float
    performance_materiality: float
    pcaob_compliant: bool
    description: Optional[str]
    lead_auditor_id: uuid.UUID
    created_at: str

    model_config = {"from_attributes": True}

    @classmethod
    def from_orm(cls, obj: Engagement) -> "EngagementResponse":
        return cls(
            id=obj.id,
            client_name=obj.client_name,
            client_industry=obj.client_industry,
            fiscal_year_end=obj.fiscal_year_end,
            engagement_type=obj.engagement_type,
            status=obj.status.value,
            materiality_threshold=float(obj.materiality_threshold),
            performance_materiality=float(obj.performance_materiality),
            pcaob_compliant=obj.pcaob_compliant,
            description=obj.description,
            lead_auditor_id=obj.lead_auditor_id,
            created_at=obj.created_at.isoformat() if obj.created_at else "",
        )


# ── Routes ───────────────────────────────────────────────────────────────────

@router.post("", response_model=EngagementResponse, status_code=status.HTTP_201_CREATED)
async def create_engagement(
    data: EngagementCreate,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> EngagementResponse:
    engagement = Engagement(
        lead_auditor_id=current_user.id,
        **data.model_dump(),
    )
    db.add(engagement)
    await db.flush()

    await log_event(
        db,
        action="engagement_created",
        resource_type="engagement",
        resource_id=str(engagement.id),
        user_id=current_user.id,
        engagement_id=engagement.id,
        detail={
            "client": engagement.client_name,
            "materiality": float(engagement.materiality_threshold),
            "fiscal_year_end": engagement.fiscal_year_end.isoformat(),
        },
    )
    return EngagementResponse.from_orm(engagement)


@router.get("", response_model=List[EngagementResponse])
async def list_engagements(
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    status_filter: Optional[EngagementStatus] = Query(None, alias="status"),
) -> List[EngagementResponse]:
    query = select(Engagement).order_by(Engagement.created_at.desc()).offset(skip).limit(limit)
    if status_filter:
        query = query.where(Engagement.status == status_filter)
    result = await db.execute(query)
    return [EngagementResponse.from_orm(e) for e in result.scalars().all()]


@router.get("/{engagement_id}", response_model=EngagementResponse)
async def get_engagement(
    engagement_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> EngagementResponse:
    result = await db.execute(select(Engagement).where(Engagement.id == engagement_id))
    engagement = result.scalar_one_or_none()
    if not engagement:
        raise HTTPException(status_code=404, detail="Engagement not found")
    return EngagementResponse.from_orm(engagement)


@router.patch("/{engagement_id}", response_model=EngagementResponse)
async def update_engagement(
    engagement_id: uuid.UUID,
    data: EngagementUpdate,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> EngagementResponse:
    result = await db.execute(select(Engagement).where(Engagement.id == engagement_id))
    engagement = result.scalar_one_or_none()
    if not engagement:
        raise HTTPException(status_code=404, detail="Engagement not found")

    changes = data.model_dump(exclude_none=True)
    for field, value in changes.items():
        setattr(engagement, field, value)

    await db.flush()

    if changes:
        await log_event(
            db,
            action="engagement_updated",
            resource_type="engagement",
            resource_id=str(engagement.id),
            user_id=current_user.id,
            engagement_id=engagement.id,
            detail={
                "fields_changed": list(changes.keys()),
                "new_status": engagement.status.value,
            },
        )
    return EngagementResponse.from_orm(engagement)
