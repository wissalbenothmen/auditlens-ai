from __future__ import annotations
"""
AuditLens AI — JE Anomaly Detection Service (UC-02)
====================================================
Rule-based + statistical + GPT-4.1 scoring.
Anomaly Risk Score: 0–100 (≥70 High Risk, 40–69 Medium, <40 Low)
"""

import math
import statistics
from typing import Optional

import httpx

from app.config import get_settings
from app.models.anomaly_flag import AnomalyType, RiskLevel
from app.models.journal_entry import JournalEntry

settings = get_settings()

# Rule weights that contribute to the composite anomaly score
RULE_WEIGHTS = {
    AnomalyType.ROUND_AMOUNT: 20,
    AnomalyType.WEEKEND_POSTING: 15,
    AnomalyType.AFTER_HOURS: 15,
    AnomalyType.NO_DOCUMENT_REF: 20,
    AnomalyType.LATE_PERIOD: 25,
    AnomalyType.MANAGEMENT_OVERRIDE: 30,
    AnomalyType.VAGUE_DESCRIPTION: 15,
}


def _is_round_amount(amount: float, threshold: float = 1000.0) -> bool:
    """Amount ≥ threshold and divisible by 100 (or 1000 for large amounts)."""
    if amount < threshold:
        return False
    return amount % 100 == 0


def _is_vague_description(description: str) -> bool:
    vague_phrases = [
        "miscellaneous", "other", "misc", "adjustment", "rounding",
        "correction", "true-up", "accrual", "general", "various",
    ]
    desc = description.lower().strip()
    if len(desc) < 10:
        return True
    return any(phrase in desc for phrase in vague_phrases)


def score_rule_based(je: JournalEntry) -> tuple[int, list[AnomalyType]]:
    """Return (score 0-100, list of triggered rule types)."""
    triggered: list[AnomalyType] = []
    raw_score = 0

    amount = float(je.debit_amount or 0) + float(je.credit_amount or 0)
    if _is_round_amount(amount, settings.ROUND_AMOUNT_THRESHOLD):
        triggered.append(AnomalyType.ROUND_AMOUNT)
        raw_score += RULE_WEIGHTS[AnomalyType.ROUND_AMOUNT]

    if je.weekend_posting:
        triggered.append(AnomalyType.WEEKEND_POSTING)
        raw_score += RULE_WEIGHTS[AnomalyType.WEEKEND_POSTING]

    if je.posted_after_hours:
        triggered.append(AnomalyType.AFTER_HOURS)
        raw_score += RULE_WEIGHTS[AnomalyType.AFTER_HOURS]

    if not je.document_ref or je.document_ref.strip() == "":
        triggered.append(AnomalyType.NO_DOCUMENT_REF)
        raw_score += RULE_WEIGHTS[AnomalyType.NO_DOCUMENT_REF]

    if je.is_late_period:
        triggered.append(AnomalyType.LATE_PERIOD)
        raw_score += RULE_WEIGHTS[AnomalyType.LATE_PERIOD]

    if _is_vague_description(je.description):
        triggered.append(AnomalyType.VAGUE_DESCRIPTION)
        raw_score += RULE_WEIGHTS[AnomalyType.VAGUE_DESCRIPTION]

    # Cap at 100
    return min(raw_score, 100), triggered


def score_statistical(
    je: JournalEntry,
    population_amounts: list[float],
) -> tuple[int, bool]:
    """Return (statistical_contribution 0-30, is_outlier).
    Outlier = amount > mean + 3*std_dev."""
    if len(population_amounts) < 10:
        return 0, False

    amount = float(je.debit_amount or 0) + float(je.credit_amount or 0)
    mean = statistics.mean(population_amounts)
    stdev = statistics.stdev(population_amounts)

    if stdev == 0:
        if amount != mean:
            return 30, True
        return 0, False

    z_score = abs(amount - mean) / stdev
    is_outlier = z_score > 3.0

    if is_outlier:
        contribution = min(int(10 * math.log1p(z_score - 3)), 30)
        return contribution, True
    return 0, False


def risk_level_from_score(score: int) -> RiskLevel:
    if score >= settings.ANOMALY_HIGH_RISK_THRESHOLD:
        return RiskLevel.HIGH
    if score >= settings.ANOMALY_MEDIUM_RISK_THRESHOLD:
        return RiskLevel.MEDIUM
    return RiskLevel.LOW


async def generate_gpt_explanation(
    je: JournalEntry,
    triggered_rules: list[AnomalyType],
    score: int,
) -> Optional[str]:
    """GPT-4.1 narrative for HIGH risk entries."""
    if not settings.OPENAI_API_KEY or score < settings.ANOMALY_HIGH_RISK_THRESHOLD:
        return None

    rules_text = ", ".join(r.value.replace("_", " ") for r in triggered_rules)
    prompt = (
        f"You are an expert financial auditor. A journal entry has been flagged with anomaly score {score}/100.\n"
        f"Entry details:\n"
        f"- JE Number: {je.je_number}\n"
        f"- Amount: ${float(je.debit_amount or 0) + float(je.credit_amount or 0):,.2f}\n"
        f"- Description: {je.description}\n"
        f"- Prepared by: {je.prepared_by}\n"
        f"- Posting date: {je.posting_date}\n"
        f"- Triggered rules: {rules_text}\n\n"
        "Provide a concise 2-3 sentence audit narrative explaining why this entry is suspicious "
        "and what the auditor should investigate. Use professional audit language."
    )

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY}"},
                json={
                    "model": settings.OPENAI_MODEL,
                    "messages": [{"role": "user", "content": prompt}],
                    "max_tokens": 300,
                    "temperature": 0.3,
                },
            )
            response.raise_for_status()
            return response.json()["choices"][0]["message"]["content"].strip()
    except Exception:
        return None


async def analyze_journal_entry(
    je: JournalEntry,
    population_amounts: Optional[list[float]] = None,
) -> dict:
    """Full anomaly analysis for a single JE. Returns scoring dict."""
    rule_score, triggered = score_rule_based(je)
    stat_contrib, is_outlier = score_statistical(je, population_amounts or [])

    if is_outlier:
        triggered.append(AnomalyType.STATISTICAL_OUTLIER)

    composite_score = min(rule_score + stat_contrib, 100)
    risk = risk_level_from_score(composite_score)
    gpt_narrative = await generate_gpt_explanation(je, triggered, composite_score)

    return {
        "score": composite_score,
        "risk_level": risk,
        "triggered_rules": triggered,
        "is_statistical_outlier": is_outlier,
        "gpt_narrative": gpt_narrative,
    }
