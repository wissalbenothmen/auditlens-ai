from __future__ import annotations
"""
AuditLens AI — Anomaly Detection Unit Tests (UC-02)
====================================================
Tests for:
- Rule-based scoring (round amounts, weekend, after-hours, no doc ref, vague desc)
- Statistical outlier detection (z-score > 3)
- Risk level mapping (LOW/MEDIUM/HIGH)
- Composite score capping at 100
"""

from datetime import date
from unittest.mock import MagicMock

import pytest

from app.models.anomaly_flag import AnomalyType
from app.models.journal_entry import JournalEntry
from app.services.anomaly_detection import (
    _is_round_amount,
    _is_vague_description,
    risk_level_from_score,
    score_rule_based,
    score_statistical,
)


def _make_je(**kwargs) -> JournalEntry:
    defaults = {
        "je_number": "JE-001",
        "posting_date": date(2024, 3, 15),  # Friday
        "account_code": "1001",
        "account_name": "Cash",
        "debit_amount": 500.0,
        "credit_amount": 0.0,
        "description": "Standard operating expense payment",
        "prepared_by": "John Doe",
        "source_system": "ERP",
        "document_ref": "INV-12345",
        "is_late_period": False,
        "weekend_posting": False,
        "posted_after_hours": False,
    }
    defaults.update(kwargs)
    je = MagicMock(spec=JournalEntry)
    for k, v in defaults.items():
        setattr(je, k, v)
    return je


class TestRoundAmountRule:
    def test_round_amount_above_threshold(self):
        assert _is_round_amount(10000.0, 1000.0) is True

    def test_round_amount_not_divisible(self):
        assert _is_round_amount(10150.0, 1000.0) is False

    def test_round_amount_below_threshold(self):
        assert _is_round_amount(500.0, 1000.0) is False

    def test_round_amount_exactly_at_threshold(self):
        assert _is_round_amount(1000.0, 1000.0) is True


class TestVagueDescriptionRule:
    def test_vague_misc_description(self):
        assert _is_vague_description("Miscellaneous") is True

    def test_vague_short_description(self):
        assert _is_vague_description("adj") is True

    def test_clear_description(self):
        assert _is_vague_description("Payment for IT services contract #2024-Q1") is False

    def test_adjustment_in_description(self):
        assert _is_vague_description("Year-end true-up adjustment") is True


class TestRuleBasedScoring:
    def test_clean_je_scores_zero(self):
        je = _make_je()
        score, triggered = score_rule_based(je)
        assert score == 0
        assert triggered == []

    def test_round_amount_triggers(self):
        je = _make_je(debit_amount=5000.0, credit_amount=0.0)
        score, triggered = score_rule_based(je)
        assert AnomalyType.ROUND_AMOUNT in triggered
        assert score > 0

    def test_weekend_posting_triggers(self):
        je = _make_je(weekend_posting=True)
        score, triggered = score_rule_based(je)
        assert AnomalyType.WEEKEND_POSTING in triggered

    def test_after_hours_triggers(self):
        je = _make_je(posted_after_hours=True)
        score, triggered = score_rule_based(je)
        assert AnomalyType.AFTER_HOURS in triggered

    def test_no_document_ref_triggers(self):
        je = _make_je(document_ref=None)
        score, triggered = score_rule_based(je)
        assert AnomalyType.NO_DOCUMENT_REF in triggered

    def test_late_period_triggers(self):
        je = _make_je(is_late_period=True)
        score, triggered = score_rule_based(je)
        assert AnomalyType.LATE_PERIOD in triggered

    def test_vague_description_triggers(self):
        je = _make_je(description="misc")
        score, triggered = score_rule_based(je)
        assert AnomalyType.VAGUE_DESCRIPTION in triggered

    def test_multiple_rules_cumulate(self):
        je = _make_je(
            debit_amount=5000.0,
            weekend_posting=True,
            document_ref=None,
            is_late_period=True,
            description="adjustment",
        )
        score, triggered = score_rule_based(je)
        assert score >= 60
        assert len(triggered) >= 4

    def test_score_capped_at_100(self):
        je = _make_je(
            debit_amount=100000.0,
            weekend_posting=True,
            posted_after_hours=True,
            document_ref=None,
            is_late_period=True,
            description="misc",
        )
        score, _ = score_rule_based(je)
        assert score <= 100


class TestStatisticalScoring:
    def test_normal_amount_not_outlier(self):
        amounts = [1000.0] * 50 + [1200.0] * 10
        je = _make_je(debit_amount=1050.0)
        score, is_outlier = score_statistical(je, amounts)
        assert is_outlier is False

    def test_extreme_outlier_detected(self):
        amounts = [100.0] * 100
        je = _make_je(debit_amount=5000.0)
        score, is_outlier = score_statistical(je, amounts)
        assert is_outlier is True
        assert score > 0

    def test_insufficient_population_returns_zero(self):
        amounts = [1000.0] * 5
        je = _make_je(debit_amount=10000.0)
        score, is_outlier = score_statistical(je, amounts)
        assert score == 0
        assert is_outlier is False


class TestRiskLevelMapping:
    def test_low_risk(self):
        assert risk_level_from_score(30).value == "low"

    def test_medium_risk(self):
        assert risk_level_from_score(55).value == "medium"

    def test_high_risk(self):
        assert risk_level_from_score(75).value == "high"

    def test_boundary_medium(self):
        assert risk_level_from_score(40).value == "medium"

    def test_boundary_high(self):
        assert risk_level_from_score(70).value == "high"
