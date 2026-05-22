"""AuditLens AI — Celery tasks for bulk JE ingestion and anomaly scoring."""
from __future__ import annotations

import asyncio
import uuid
from typing import Optional

from app.workers.celery_app import celery_app


@celery_app.task(bind=True, name="auditlens.ingest_je_file", max_retries=3)
def ingest_je_file(
    self,
    engagement_id: str,
    file_content_b64: str,
    filename: str,
    run_anomaly_detection: bool = True,
) -> dict:
    """
    Celery task: parse and ingest a JE file asynchronously.
    Used for large uploads that would timeout on the HTTP request.
    """
    import base64

    try:
        content = base64.b64decode(file_content_b64)
        # Run the async ingestion pipeline in a new event loop
        result = asyncio.run(_async_ingest(
            engagement_id=uuid.UUID(engagement_id),
            content=content,
            filename=filename,
            run_anomaly_detection=run_anomaly_detection,
        ))
        return result
    except Exception as exc:
        raise self.retry(exc=exc, countdown=5 * (self.request.retries + 1))


async def _async_ingest(
    engagement_id: uuid.UUID,
    content: bytes,
    filename: str,
    run_anomaly_detection: bool,
) -> dict:
    from app.database import AsyncSessionLocal
    from app.services.anomaly_detection import analyze_journal_entry
    from app.services.ingestion import (
        build_journal_entries,
        parse_csv_or_excel,
        validate_dataframe,
    )
    from app.models.anomaly_flag import AnomalyFlag

    df = parse_csv_or_excel(content, filename)
    entries, warnings = build_journal_entries(df, engagement_id)

    async with AsyncSessionLocal() as db:
        for je in entries:
            db.add(je)
        await db.flush()

        if run_anomaly_detection and entries:
            amounts = [float(je.debit_amount or 0) + float(je.credit_amount or 0) for je in entries]
            high_risk = medium_risk = 0

            for je in entries:
                analysis = await analyze_journal_entry(je, amounts)
                score = analysis["score"]
                je.anomaly_score = score
                risk = analysis["risk_level"]
                if risk.value == "high":
                    high_risk += 1
                elif risk.value == "medium":
                    medium_risk += 1

                for rule_type in analysis["triggered_rules"]:
                    db.add(AnomalyFlag(
                        journal_entry_id=je.id,
                        engagement_id=engagement_id,
                        anomaly_type=rule_type,
                        risk_level=risk,
                        score=score,
                        explanation=f"Rule: {rule_type.value.replace('_', ' ').title()}",
                        gpt_narrative=analysis.get("gpt_narrative"),
                        is_resolved=0,
                    ))

            await db.flush()
        else:
            high_risk = medium_risk = 0

        await db.commit()

    return {
        "imported": len(entries),
        "warnings": warnings,
        "high_risk_count": high_risk,
        "medium_risk_count": medium_risk,
    }
