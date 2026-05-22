"""AuditLens AI — AICPA Sampling router (UC-03)."""
from __future__ import annotations

import uuid
from typing import Annotated, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_auditor
from app.models.audit_sample import AuditSample, SamplingMethod
from app.models.journal_entry import JournalEntry
from app.models.user import User
from app.services.sampling import calculate_sample_size, select_sample

router = APIRouter(prefix="/sampling", tags=["Audit Sampling"])


class SamplingRequest(BaseModel):
    engagement_id: uuid.UUID
    name: str = Field(min_length=1, max_length=300)
    sampling_method: SamplingMethod
    confidence_level: str = Field(default="95", pattern="^(90|95|99)$")
    tolerable_misstatement: float = Field(gt=0)
    expected_misstatement: float = Field(ge=0, default=0.0)
    workpaper_ref: Optional[str] = Field(None, max_length=100)
    notes: Optional[str] = None


class SamplingResponse(BaseModel):
    id: uuid.UUID
    engagement_id: uuid.UUID
    name: str
    sampling_method: str
    confidence_level: str
    population_size: int
    population_value: float
    sample_size: int
    tolerable_misstatement: float
    expected_misstatement: float
    sampled_je_ids: Optional[List[str]]
    workpaper_ref: Optional[str]
    notes: Optional[str]
    created_at: str

    model_config = {"from_attributes": True}

    @classmethod
    def from_orm(cls, s: AuditSample) -> "SamplingResponse":
        return cls(
            id=s.id,
            engagement_id=s.engagement_id,
            name=s.name,
            sampling_method=s.sampling_method.value,
            confidence_level=s.confidence_level,
            population_size=s.population_size,
            population_value=float(s.population_value or 0),
            sample_size=s.sample_size,
            tolerable_misstatement=float(s.tolerable_misstatement),
            expected_misstatement=float(s.expected_misstatement or 0),
            sampled_je_ids=[str(j) for j in (s.sampled_je_ids or [])],
            workpaper_ref=s.workpaper_ref,
            notes=s.notes,
            created_at=s.created_at.isoformat() if s.created_at else "",
        )


@router.post("", response_model=SamplingResponse, status_code=status.HTTP_201_CREATED)
async def create_sample(
    data: SamplingRequest,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> SamplingResponse:
    """UC-03: Create AICPA statistical sample from engagement JEs."""
    # Load all JEs for the engagement
    result = await db.execute(
        select(JournalEntry)
        .where(JournalEntry.engagement_id == data.engagement_id)
        .order_by(JournalEntry.posting_date)
    )
    all_jes = result.scalars().all()

    if not all_jes:
        raise HTTPException(status_code=404, detail="No journal entries found for this engagement")

    je_ids = [je.id for je in all_jes]
    amounts = [float(je.debit_amount or 0) + float(je.credit_amount or 0) for je in all_jes]
    population_value = sum(amounts)
    population_size = len(je_ids)

    sample_size = calculate_sample_size(
        method=data.sampling_method.value,
        population_size=population_size,
        population_value=population_value,
        tolerable_misstatement=data.tolerable_misstatement,
        expected_misstatement=data.expected_misstatement,
        confidence_level=data.confidence_level,
    )

    sampled_ids = select_sample(
        je_ids=je_ids,
        sample_size=sample_size,
        method=data.sampling_method.value,
        population_values=amounts,
    )

    sample = AuditSample(
        engagement_id=data.engagement_id,
        name=data.name,
        sampling_method=data.sampling_method,
        confidence_level=data.confidence_level,
        population_size=population_size,
        population_value=population_value,
        sample_size=sample_size,
        tolerable_misstatement=data.tolerable_misstatement,
        expected_misstatement=data.expected_misstatement,
        sampled_je_ids=[str(i) for i in sampled_ids],
        workpaper_ref=data.workpaper_ref,
        notes=data.notes,
        created_by_id=current_user.id,
    )
    db.add(sample)
    await db.flush()
    return SamplingResponse.from_orm(sample)


@router.get("/{engagement_id}", response_model=List[SamplingResponse])
async def list_samples(
    engagement_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> List[SamplingResponse]:
    result = await db.execute(
        select(AuditSample)
        .where(AuditSample.engagement_id == engagement_id)
        .order_by(AuditSample.created_at.desc())
    )
    return [SamplingResponse.from_orm(s) for s in result.scalars().all()]
