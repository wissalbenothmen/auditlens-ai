"""AuditLens AI — Audit Trail router (UC-12)."""
from __future__ import annotations

import uuid
from typing import Annotated, List, Optional

from fastapi import APIRouter, Depends, Query
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_auditor
from app.models.audit_trail import AuditTrailEvent
from app.models.engagement import Engagement
from app.models.user import User
from app.services.audit_trail import export_audit_trail_text, verify_hash_chain

router = APIRouter(prefix="/audit-trail", tags=["Audit Trail"])


class AuditEventResponse(BaseModel):
    id: uuid.UUID
    action: str
    resource_type: str
    resource_id: Optional[str]
    user_id: Optional[uuid.UUID]
    user_name: Optional[str]
    engagement_id: Optional[uuid.UUID]
    sha256_hash: Optional[str]
    created_at: str

    model_config = {"from_attributes": True}

    @classmethod
    def from_orm(cls, e: AuditTrailEvent, user_name: Optional[str] = None) -> "AuditEventResponse":
        return cls(
            id=e.id,
            action=e.action,
            resource_type=e.resource_type,
            resource_id=e.resource_id,
            user_id=e.user_id,
            user_name=user_name,
            engagement_id=e.engagement_id,
            sha256_hash=e.sha256_hash,
            created_at=e.created_at.isoformat() if e.created_at else "",
        )


@router.get("/{engagement_id}", response_model=List[AuditEventResponse])
async def list_audit_events(
    engagement_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=500),
) -> List[AuditEventResponse]:
    from sqlalchemy.orm import selectinload
    result = await db.execute(
        select(AuditTrailEvent)
        .where(AuditTrailEvent.engagement_id == engagement_id)
        .order_by(AuditTrailEvent.created_at.desc())
        .offset(skip)
        .limit(limit)
    )
    events = result.scalars().all()

    # Batch-load user names
    user_ids = {e.user_id for e in events if e.user_id}
    user_map: dict = {}
    if user_ids:
        users_result = await db.execute(select(User).where(User.id.in_(user_ids)))
        for u in users_result.scalars().all():
            user_map[u.id] = u.full_name or u.email

    return [AuditEventResponse.from_orm(e, user_map.get(e.user_id)) for e in events]


@router.get("/{engagement_id}/verify")
async def verify_integrity(
    engagement_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Verify the SHA-256 hash chain integrity of the audit trail."""
    result = await db.execute(
        select(AuditTrailEvent)
        .where(AuditTrailEvent.engagement_id == engagement_id)
        .order_by(AuditTrailEvent.created_at)
    )
    events = result.scalars().all()
    return verify_hash_chain(list(events))


@router.get("/{engagement_id}/export", response_class=PlainTextResponse)
async def export_audit_trail(
    engagement_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> str:
    """Export full audit trail as plain text (SEC/PCAOB format)."""
    # Get engagement name
    eng_result = await db.execute(select(Engagement).where(Engagement.id == engagement_id))
    engagement = eng_result.scalar_one_or_none()
    engagement_name = engagement.client_name if engagement else str(engagement_id)

    result = await db.execute(
        select(AuditTrailEvent)
        .where(AuditTrailEvent.engagement_id == engagement_id)
        .order_by(AuditTrailEvent.created_at)
    )
    events = result.scalars().all()
    return export_audit_trail_text(list(events), engagement_name)
