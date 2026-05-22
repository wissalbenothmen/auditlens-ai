"""AuditLens AI — Fraud indicators & Benford's Law router (UC-11)."""
from __future__ import annotations

import uuid
from typing import Annotated, List

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_auditor
from app.models.journal_entry import JournalEntry
from app.models.user import User
from app.services.fraud_detection import (
    benford_analysis,
    detect_duplicate_payments,
    detect_fictitious_vendors,
    detect_split_payments,
)

router = APIRouter(prefix="/fraud", tags=["Fraud Detection"])


class BenfordResult(BaseModel):
    n: int
    sufficient_data: bool
    chi_square: float | None
    p_value: float | None
    deviates: bool
    digit_distribution: dict


class VendorInput(BaseModel):
    vendors: List[dict] = Field(description="List of vendor dicts with name, tax_id, address")
    entries: List[dict] = Field(default=[], description="Payment entries for duplicate/split checks")
    approval_threshold: float = Field(default=10000.0, gt=0)


@router.get("/{engagement_id}/benford", response_model=BenfordResult)
async def run_benford_analysis(
    engagement_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> BenfordResult:
    """UC-11: Run Benford's Law chi-square test on all JE amounts."""
    result = await db.execute(
        select(JournalEntry).where(JournalEntry.engagement_id == engagement_id)
    )
    jes = result.scalars().all()

    if not jes:
        raise HTTPException(status_code=404, detail="No journal entries found for this engagement")

    amounts = [
        float(je.debit_amount or 0) + float(je.credit_amount or 0)
        for je in jes
        if float(je.debit_amount or 0) + float(je.credit_amount or 0) > 0
    ]

    analysis = benford_analysis(amounts)
    return BenfordResult(**analysis)


@router.post("/{engagement_id}/duplicate-payments")
async def check_duplicate_payments(
    engagement_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """UC-11: Detect duplicate payment JEs."""
    result = await db.execute(
        select(JournalEntry).where(JournalEntry.engagement_id == engagement_id)
    )
    jes = result.scalars().all()

    entries = [
        {
            "id": str(je.id),
            "amount": float(je.debit_amount or 0) + float(je.credit_amount or 0),
            "vendor": je.description,
            "date": je.posting_date.isoformat() if je.posting_date else "",
            "description": je.description,
        }
        for je in jes
    ]

    duplicates = detect_duplicate_payments(entries)
    return {
        "total_entries": len(entries),
        "duplicate_groups": len(duplicates),
        "duplicates": duplicates,
    }


@router.post("/{engagement_id}/split-payments")
async def check_split_payments(
    engagement_id: uuid.UUID,
    approval_threshold: float = 10000.0,
    current_user: User = Depends(require_auditor),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """UC-11: Detect split payment patterns below approval threshold."""
    result = await db.execute(
        select(JournalEntry).where(JournalEntry.engagement_id == engagement_id)
    )
    jes = result.scalars().all()

    entries = [
        {
            "id": str(je.id),
            "amount": float(je.debit_amount or 0) + float(je.credit_amount or 0),
            # use description as vendor proxy (consistent with duplicate-payments)
            "vendor": je.description or je.prepared_by or "Unknown",
            "date": je.posting_date.isoformat() if je.posting_date else "",
            "je_number": je.je_number,
            "prepared_by": je.prepared_by,
        }
        for je in jes
    ]

    splits = detect_split_payments(entries, approval_threshold=approval_threshold)
    return {
        "total_entries": len(entries),
        "split_patterns": len(splits),
        "approval_threshold": approval_threshold,
        "splits": splits,
    }


@router.get("/{engagement_id}/risk-indicators")
async def get_risk_indicators(
    engagement_id: uuid.UUID,
    round_threshold: int = 1000,
    current_user: User = Depends(require_auditor),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """UC-11: Aggregate risk indicators — round amounts, weekend/late-period postings, vague descriptions, preparer concentration."""
    result = await db.execute(
        select(JournalEntry).where(JournalEntry.engagement_id == engagement_id)
    )
    jes = result.scalars().all()

    VAGUE = {"misc", "miscellaneous", "other", "adjustment", "adjustments",
              "general", "various", "expense", "expenses", "fee", "fees", "reversal"}

    round_amounts, weekend_entries, late_period_entries, vague_entries = [], [], [], []
    preparer_counts: dict = {}
    preparer_amounts: dict = {}

    for je in jes:
        amount = float(je.debit_amount or 0) + float(je.credit_amount or 0)
        date_str = je.posting_date.isoformat() if je.posting_date else ""
        entry = {
            "je_number": je.je_number,
            "amount": amount,
            "description": je.description,
            "date": date_str,
            "prepared_by": je.prepared_by,
        }

        if amount >= round_threshold and round_threshold > 0 and amount % round_threshold == 0:
            round_amounts.append(entry)

        if je.weekend_posting:
            weekend_entries.append(entry)

        if je.is_late_period:
            late_period_entries.append(entry)

        if je.description:
            words = {w.rstrip("s") for w in je.description.lower().split()}
            if words & VAGUE:
                vague_entries.append(entry)

        preparer = je.prepared_by or "Unknown"
        preparer_counts[preparer] = preparer_counts.get(preparer, 0) + 1
        preparer_amounts[preparer] = preparer_amounts.get(preparer, 0) + amount

    preparers = [
        {"name": k, "count": preparer_counts[k], "total_amount": round(preparer_amounts[k], 2)}
        for k in preparer_counts
    ]
    preparers.sort(key=lambda x: x["total_amount"], reverse=True)

    return {
        "total_entries": len(jes),
        "round_amounts": sorted(round_amounts, key=lambda x: x["amount"], reverse=True),
        "round_amount_count": len(round_amounts),
        "weekend_entries": sorted(weekend_entries, key=lambda x: x["amount"], reverse=True),
        "weekend_count": len(weekend_entries),
        "late_period_entries": sorted(late_period_entries, key=lambda x: x["amount"], reverse=True),
        "late_period_count": len(late_period_entries),
        "vague_entries": sorted(vague_entries, key=lambda x: x["amount"], reverse=True),
        "vague_count": len(vague_entries),
        "preparer_concentration": preparers,
    }


@router.post("/vendor-screening")
async def screen_vendors(
    data: VendorInput,
    current_user: Annotated[User, Depends(require_auditor)],
) -> dict:
    """UC-11: Screen vendors for fictitious vendor indicators."""
    flagged = detect_fictitious_vendors(data.vendors)
    return {
        "total_vendors": len(data.vendors),
        "flagged_vendors": len(flagged),
        "results": flagged,
    }
