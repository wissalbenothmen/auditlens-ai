"""AuditLens AI — Reconciliation router (UC-04)."""
from __future__ import annotations

import uuid
from typing import Annotated, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_auditor
from app.models.reconciliation import ReconciliationItem, ReconciliationStatus
from app.models.user import User
from app.services.voice_transcription import generate_reconciliation_narrative

router = APIRouter(prefix="/reconciliation", tags=["Reconciliation"])


class ReconciliationCreate(BaseModel):
    engagement_id: uuid.UUID
    account_code: str = Field(min_length=1, max_length=50)
    account_name: str = Field(min_length=1, max_length=300)
    period: str = Field(min_length=1, max_length=20)
    gl_balance: float
    subledger_balance: Optional[float] = None
    bank_balance: Optional[float] = None
    use_gpt_narrative: bool = True


class ReconciliationUpdate(BaseModel):
    status: Optional[ReconciliationStatus] = None
    resolution_note: Optional[str] = None


class ReconciliationResponse(BaseModel):
    id: uuid.UUID
    engagement_id: uuid.UUID
    account_code: str
    account_name: str
    period: str
    gl_balance: float
    subledger_balance: Optional[float]
    bank_balance: Optional[float]
    variance: float
    status: str
    is_material: bool
    gpt_narrative: Optional[str]
    resolution_note: Optional[str]
    created_at: str

    model_config = {"from_attributes": True}

    @classmethod
    def from_orm(cls, r: ReconciliationItem, materiality: float = 0.0) -> "ReconciliationResponse":
        return cls(
            id=r.id,
            engagement_id=r.engagement_id,
            account_code=r.account_code,
            account_name=r.account_name,
            period=r.period,
            gl_balance=float(r.gl_balance),
            subledger_balance=float(r.subledger_balance) if r.subledger_balance else None,
            bank_balance=float(r.bank_balance) if r.bank_balance else None,
            variance=float(r.variance),
            status=r.status.value,
            is_material=str(r.is_material).lower() == "true",
            gpt_narrative=r.gpt_narrative,
            resolution_note=r.resolution_note,
            created_at=r.created_at.isoformat() if r.created_at else "",
        )


@router.post("", response_model=ReconciliationResponse, status_code=status.HTTP_201_CREATED)
async def create_reconciliation(
    data: ReconciliationCreate,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ReconciliationResponse:
    # Compute variance (GL vs subledger primary, fallback to GL vs bank)
    compare = data.subledger_balance if data.subledger_balance is not None else data.bank_balance
    variance = (data.gl_balance - compare) if compare is not None else 0.0

    # Determine status
    reconciliation_status = (
        ReconciliationStatus.MATCHED if abs(variance) < 0.01 else ReconciliationStatus.DISCREPANCY
    )

    gpt_narrative = None
    if data.use_gpt_narrative and abs(variance) > 0.01:
        gpt_narrative = await generate_reconciliation_narrative(
            account_code=data.account_code,
            account_name=data.account_name,
            variance=variance,
            gl_balance=data.gl_balance,
            subledger_balance=data.subledger_balance,
            materiality_threshold=0.0,
        )

    item = ReconciliationItem(
        engagement_id=data.engagement_id,
        account_code=data.account_code,
        account_name=data.account_name,
        period=data.period,
        gl_balance=data.gl_balance,
        subledger_balance=data.subledger_balance,
        bank_balance=data.bank_balance,
        variance=variance,
        status=reconciliation_status,
        is_material="false",
        gpt_narrative=gpt_narrative,
    )
    db.add(item)
    await db.flush()
    return ReconciliationResponse.from_orm(item)


@router.get("/{engagement_id}", response_model=List[ReconciliationResponse])
async def list_reconciliations(
    engagement_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    status_filter: Optional[ReconciliationStatus] = None,
) -> List[ReconciliationResponse]:
    query = (
        select(ReconciliationItem)
        .where(ReconciliationItem.engagement_id == engagement_id)
        .order_by(ReconciliationItem.account_code)
    )
    if status_filter:
        query = query.where(ReconciliationItem.status == status_filter)

    result = await db.execute(query)
    return [ReconciliationResponse.from_orm(r) for r in result.scalars().all()]


@router.patch("/{item_id}", response_model=ReconciliationResponse)
async def update_reconciliation(
    item_id: uuid.UUID,
    data: ReconciliationUpdate,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ReconciliationResponse:
    result = await db.execute(select(ReconciliationItem).where(ReconciliationItem.id == item_id))
    item = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Reconciliation item not found")

    if data.status:
        item.status = data.status
    if data.resolution_note:
        item.resolution_note = data.resolution_note

    await db.flush()
    return ReconciliationResponse.from_orm(item)
