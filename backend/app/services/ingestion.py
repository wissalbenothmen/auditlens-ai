from __future__ import annotations
"""
AuditLens AI — JE Ingestion Service (UC-01)
============================================
Handles CSV / Excel / ERP API ingestion, debit-credit balance validation,
and Elasticsearch indexing.
"""

import io
import uuid
from datetime import date, datetime
from typing import Any, Optional

import pandas as pd
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.journal_entry import JournalEntry
from app.services.anomaly_detection import analyze_journal_entry


def _parse_date(value: Any) -> Optional[date]:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None
    if isinstance(value, (date, datetime)):
        return value.date() if isinstance(value, datetime) else value
    try:
        return pd.to_datetime(str(value)).date()
    except Exception:
        return None


def _is_after_hours(posting_dt: Optional[datetime]) -> bool:
    if posting_dt is None:
        return False
    return posting_dt.hour < 7 or posting_dt.hour >= 20


def _is_weekend(posting_date: Optional[date]) -> bool:
    if posting_date is None:
        return False
    return posting_date.weekday() >= 5  # Saturday=5, Sunday=6


def parse_csv_or_excel(file_content: bytes, filename: str) -> pd.DataFrame:
    """Parse uploaded CSV or Excel file into a DataFrame."""
    buf = io.BytesIO(file_content)
    if filename.lower().endswith((".xlsx", ".xls")):
        df = pd.read_excel(buf, dtype=str)
    else:
        df = pd.read_csv(buf, dtype=str)

    # Normalize column names: strip whitespace, lowercase
    df.columns = [c.strip().lower().replace(" ", "_") for c in df.columns]
    return df


REQUIRED_COLUMNS = {"je_number", "posting_date", "account_code", "account_name"}
AMOUNT_COLUMNS_DEBIT = ["debit", "debit_amount", "dr"]
AMOUNT_COLUMNS_CREDIT = ["credit", "credit_amount", "cr"]


def validate_dataframe(df: pd.DataFrame) -> list[str]:
    """Return list of validation errors."""
    errors = []
    missing = REQUIRED_COLUMNS - set(df.columns)
    if missing:
        errors.append(f"Missing required columns: {sorted(missing)}")
    return errors


def build_journal_entries(
    df: pd.DataFrame,
    engagement_id: uuid.UUID,
) -> tuple[list[JournalEntry], list[str]]:
    """Convert DataFrame rows to JournalEntry objects. Returns (entries, warnings)."""
    entries: list[JournalEntry] = []
    warnings: list[str] = []
    total_debit = 0.0
    total_credit = 0.0

    # Identify amount columns
    debit_col = next((c for c in AMOUNT_COLUMNS_DEBIT if c in df.columns), None)
    credit_col = next((c for c in AMOUNT_COLUMNS_CREDIT if c in df.columns), None)

    for idx, row in df.iterrows():
        try:
            posting_date = _parse_date(row.get("posting_date"))
            effective_date = _parse_date(row.get("effective_date"))

            debit = float(str(row.get(debit_col, "0") or "0").replace(",", ""))
            credit = float(str(row.get(credit_col, "0") or "0").replace(",", ""))

            # Determine period from posting_date
            period = ""
            if posting_date:
                period = posting_date.strftime("%Y-%m")

            total_debit += debit
            total_credit += credit

            je = JournalEntry(
                engagement_id=engagement_id,
                je_number=str(row.get("je_number", f"ROW-{idx}")),
                posting_date=posting_date or date.today(),
                effective_date=effective_date,
                period=period or str(row.get("period", "")),
                account_code=str(row.get("account_code", "")),
                account_name=str(row.get("account_name", "")),
                debit_amount=debit,
                credit_amount=credit,
                description=str(row.get("description", row.get("memo", ""))),
                prepared_by=str(row.get("prepared_by", row.get("entered_by", ""))),
                approved_by=str(row.get("approved_by", "")) or None,
                source_system=str(row.get("source_system", "CSV Import")),
                document_ref=str(row.get("document_ref", row.get("doc_ref", ""))) or None,
                cost_center=str(row.get("cost_center", "")) or None,
                is_reversing="y" in str(row.get("is_reversing", "")).lower(),
                is_late_period=False,  # determined post-load
                weekend_posting=_is_weekend(posting_date),
                posted_after_hours=False,
                raw_row=row.to_dict(),
            )
            entries.append(je)
        except Exception as e:
            warnings.append(f"Row {idx}: {e}")

    # Debit-credit balance check
    if abs(total_debit - total_credit) > 0.01:
        warnings.append(
            f"Debit-credit imbalance: Debits={total_debit:.2f}, Credits={total_credit:.2f}, "
            f"Difference={abs(total_debit - total_credit):.2f}"
        )

    return entries, warnings


def build_es_document(je: JournalEntry) -> dict:
    """Build Elasticsearch document for a journal entry."""
    return {
        "id": str(je.id),
        "engagement_id": str(je.engagement_id),
        "je_number": je.je_number,
        "posting_date": je.posting_date.isoformat() if je.posting_date else None,
        "period": je.period,
        "account_code": je.account_code,
        "account_name": je.account_name,
        "debit_amount": float(je.debit_amount or 0),
        "credit_amount": float(je.credit_amount or 0),
        "amount": float(je.debit_amount or 0) + float(je.credit_amount or 0),
        "description": je.description,
        "prepared_by": je.prepared_by,
        "approved_by": je.approved_by,
        "source_system": je.source_system,
        "document_ref": je.document_ref,
        "anomaly_score": je.anomaly_score,
        "is_late_period": je.is_late_period,
        "weekend_posting": je.weekend_posting,
        "posted_after_hours": je.posted_after_hours,
        "created_at": je.created_at.isoformat() if je.created_at else None,
    }
