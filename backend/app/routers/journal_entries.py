from __future__ import annotations
"""
AuditLens AI — Journal Entry router (UC-01 ingestion + UC-02 anomaly analysis).
"""

import uuid
from typing import Annotated, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_auditor
from app.models.anomaly_flag import AnomalyFlag, AnomalyType
from app.models.engagement import Engagement
from app.models.journal_entry import JournalEntry
from app.models.user import User
from app.services.anomaly_detection import analyze_journal_entry, risk_level_from_score
from app.services.ingestion import (
    build_es_document,
    build_journal_entries,
    parse_csv_or_excel,
    validate_dataframe,
)

router = APIRouter(prefix="/journal-entries", tags=["Journal Entries"])


# ── Contextual explanation builder ───────────────────────────────────────────

def _build_explanation(je: "JournalEntry", rule_type: "AnomalyType", score: int) -> str:
    """Build a contextual AI-style audit narrative for each rule trigger."""
    from app.models.anomaly_flag import AnomalyType as AT
    amount = float(je.debit_amount or 0) + float(je.credit_amount or 0)
    fmt_amount = f"${amount:,.2f}"
    je_ref = je.je_number
    preparer = je.prepared_by or "unknown preparer"
    desc = je.description or "no description"
    date_str = str(je.posting_date)
    account = je.account_name or je.account_code

    if rule_type == AT.ROUND_AMOUNT:
        return (
            f"{je_ref}: {fmt_amount} round amount in {account} on {date_str} — "
            f"divisible by $1,000 with description \"{desc}\", prepared by {preparer}. "
            f"Round-number entries are a common indicator of management override per PCAOB AS 2315. "
            f"Verify supporting documentation and business purpose."
        )
    if rule_type == AT.WEEKEND_POSTING:
        return (
            f"{je_ref}: {fmt_amount} \"{desc}\" posted on a weekend ({date_str}) in {account}, "
            f"prepared by {preparer}. Weekend postings outside normal business operations — "
            f"especially at period-end — require corroborating evidence per PCAOB AS 2315."
        )
    if rule_type == AT.LATE_PERIOD:
        return (
            f"{je_ref}: {fmt_amount} \"{desc}\" in {account} posted {date_str} — "
            f"a late-period entry in the final days of the quarter by {preparer}. "
            f"Late-period adjustments are a key fraud risk indicator; obtain authorization and "
            f"confirm business rationale for the timing."
        )
    if rule_type == AT.VAGUE_DESCRIPTION:
        return (
            f"{je_ref}: {fmt_amount} in {account} on {date_str} has a non-specific description "
            f"\"{desc}\" prepared by {preparer}. Entries lacking a clear business purpose "
            f"are a red flag under PCAOB AS 2315. Request detailed supporting documentation."
        )
    if rule_type == AT.NO_DOCUMENT_REF:
        return (
            f"{je_ref}: {fmt_amount} \"{desc}\" on {date_str} in {account} — "
            f"no document reference attached, prepared by {preparer}. "
            f"Missing supporting documentation increases fraud risk; obtain invoice, approval, "
            f"or system-generated reference before closing."
        )
    if rule_type == AT.AFTER_HOURS:
        return (
            f"{je_ref}: {fmt_amount} \"{desc}\" in {account} was posted after business hours on {date_str} "
            f"by {preparer}. After-hours postings without documented authorization warrant "
            f"additional scrutiny per PCAOB AS 2315."
        )
    if rule_type == AT.STATISTICAL_OUTLIER:
        return (
            f"{je_ref}: {fmt_amount} in {account} is a statistical outlier — "
            f"significantly above the population mean for this engagement. "
            f"Prepared by {preparer} on {date_str}. Verify this entry represents a legitimate "
            f"transaction and is not an error or unauthorized adjustment."
        )
    if rule_type == AT.MANAGEMENT_OVERRIDE:
        return (
            f"{je_ref}: {fmt_amount} \"{desc}\" in {account} on {date_str} shows indicators "
            f"consistent with management override (round amount, vague description, or account 9999). "
            f"Prepared by {preparer}. Escalate to senior auditor and obtain partner-level authorization."
        )
    # fallback
    label = rule_type.value.replace("_", " ").title()
    return (
        f"{je_ref}: {fmt_amount} \"{desc}\" in {account} on {date_str} — "
        f"{label} detected (score {score}/100), prepared by {preparer}. "
        f"Requires additional audit procedures per PCAOB AS 2315."
    )


# ── Schemas ──────────────────────────────────────────────────────────────────

class JEResponse(BaseModel):
    id: uuid.UUID
    engagement_id: uuid.UUID
    je_number: str
    posting_date: str
    period: str
    account_code: str
    account_name: str
    debit_amount: float
    credit_amount: float
    description: str
    prepared_by: str
    approved_by: Optional[str]
    source_system: str
    document_ref: Optional[str]
    anomaly_score: Optional[int]
    weekend_posting: bool
    is_late_period: bool
    created_at: str

    model_config = {"from_attributes": True}

    @classmethod
    def from_orm(cls, je: JournalEntry) -> "JEResponse":
        return cls(
            id=je.id,
            engagement_id=je.engagement_id,
            je_number=je.je_number,
            posting_date=je.posting_date.isoformat() if je.posting_date else "",
            period=je.period,
            account_code=je.account_code,
            account_name=je.account_name,
            debit_amount=float(je.debit_amount or 0),
            credit_amount=float(je.credit_amount or 0),
            description=je.description,
            prepared_by=je.prepared_by,
            approved_by=je.approved_by,
            source_system=je.source_system,
            document_ref=je.document_ref,
            anomaly_score=je.anomaly_score,
            weekend_posting=je.weekend_posting,
            is_late_period=je.is_late_period,
            created_at=je.created_at.isoformat() if je.created_at else "",
        )


class IngestionResponse(BaseModel):
    imported: int
    warnings: list[str]
    high_risk_count: int
    medium_risk_count: int


class AnomalyFlagResponse(BaseModel):
    id: uuid.UUID
    journal_entry_id: uuid.UUID
    anomaly_type: str
    risk_level: str
    score: int
    explanation: str
    gpt_narrative: Optional[str]
    is_resolved: bool

    model_config = {"from_attributes": True}

    @classmethod
    def from_orm(cls, flag: AnomalyFlag) -> "AnomalyFlagResponse":
        return cls(
            id=flag.id,
            journal_entry_id=flag.journal_entry_id,
            anomaly_type=flag.anomaly_type.value,
            risk_level=flag.risk_level.value,
            score=flag.score,
            explanation=flag.explanation,
            gpt_narrative=flag.gpt_narrative,
            is_resolved=bool(flag.is_resolved),
        )


# ── Routes ───────────────────────────────────────────────────────────────────

@router.post("/upload/{engagement_id}", response_model=IngestionResponse, status_code=status.HTTP_201_CREATED)
async def upload_journal_entries(
    engagement_id: uuid.UUID,
    file: UploadFile = File(...),
    current_user: User = Depends(require_auditor),
    db: AsyncSession = Depends(get_db),
    run_anomaly_detection: bool = Query(True),
) -> IngestionResponse:
    """UC-01: Upload CSV/Excel GL file and ingest JEs with optional anomaly scoring."""
    # Verify engagement exists
    result = await db.execute(select(Engagement).where(Engagement.id == engagement_id))
    if not result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Engagement not found")

    content = await file.read()
    filename = file.filename or "upload.csv"

    df = parse_csv_or_excel(content, filename)
    errors = validate_dataframe(df)
    if errors:
        raise HTTPException(status_code=422, detail=f"Validation errors: {'; '.join(errors)}")

    entries, warnings = build_journal_entries(df, engagement_id)

    # Save entries in batches
    for je in entries:
        db.add(je)
    await db.flush()

    # Run anomaly detection if requested
    high_risk = 0
    medium_risk = 0

    if run_anomaly_detection and entries:
        amounts = [float(je.debit_amount or 0) + float(je.credit_amount or 0) for je in entries]

        for je in entries:
            analysis = await analyze_journal_entry(je, amounts)
            score = analysis["score"]
            je.anomaly_score = score

            if score >= 40:  # medium or higher
                risk = analysis["risk_level"]
                if risk.value == "high":
                    high_risk += 1
                elif risk.value == "medium":
                    medium_risk += 1

                # Create anomaly flags for each triggered rule
                for rule_type in analysis["triggered_rules"]:
                    explanation = _build_explanation(je, rule_type, score)
                    flag = AnomalyFlag(
                        journal_entry_id=je.id,
                        engagement_id=engagement_id,
                        anomaly_type=rule_type,
                        risk_level=risk,
                        score=score,
                        explanation=explanation,
                        gpt_narrative=analysis.get("gpt_narrative"),
                        is_resolved=0,
                    )
                    db.add(flag)

        await db.flush()

    return IngestionResponse(
        imported=len(entries),
        warnings=warnings,
        high_risk_count=high_risk,
        medium_risk_count=medium_risk,
    )


@router.get("/{engagement_id}", response_model=List[JEResponse])
async def list_journal_entries(
    engagement_id: uuid.UUID,
    current_user: User = Depends(require_auditor),
    db: AsyncSession = Depends(get_db),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=1000),
    min_score: Optional[int] = Query(None, ge=0, le=100),
    period: Optional[str] = Query(None),
) -> List[JEResponse]:
    query = (
        select(JournalEntry)
        .where(JournalEntry.engagement_id == engagement_id)
        .order_by(JournalEntry.anomaly_score.desc().nullslast())
        .offset(skip)
        .limit(limit)
    )
    if min_score is not None:
        query = query.where(JournalEntry.anomaly_score >= min_score)
    if period:
        query = query.where(JournalEntry.period == period)

    result = await db.execute(query)
    return [JEResponse.from_orm(je) for je in result.scalars().all()]


@router.get("/{engagement_id}/anomalies", response_model=List[AnomalyFlagResponse])
async def list_anomaly_flags(
    engagement_id: uuid.UUID,
    current_user: User = Depends(require_auditor),
    db: AsyncSession = Depends(get_db),
    risk_level: Optional[str] = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
) -> List[AnomalyFlagResponse]:
    query = (
        select(AnomalyFlag)
        .where(AnomalyFlag.engagement_id == engagement_id)
        .order_by(AnomalyFlag.score.desc())
        .offset(skip)
        .limit(limit)
    )
    if risk_level:
        query = query.where(AnomalyFlag.risk_level == risk_level)

    result = await db.execute(query)
    return [AnomalyFlagResponse.from_orm(f) for f in result.scalars().all()]


@router.patch("/anomalies/{flag_id}/resolve")
async def resolve_anomaly(
    flag_id: uuid.UUID,
    resolution_note: str,
    current_user: User = Depends(require_auditor),
    db: AsyncSession = Depends(get_db),
) -> dict:
    result = await db.execute(select(AnomalyFlag).where(AnomalyFlag.id == flag_id))
    flag = result.scalar_one_or_none()
    if not flag:
        raise HTTPException(status_code=404, detail="Anomaly flag not found")

    flag.is_resolved = 1
    flag.resolution_note = resolution_note
    flag.reviewed_by = current_user.full_name
    await db.flush()
    return {"status": "resolved", "flag_id": str(flag_id)}
