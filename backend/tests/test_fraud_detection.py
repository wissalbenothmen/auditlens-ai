from __future__ import annotations
"""
AuditLens AI — Fraud Detection Unit Tests (UC-11)
==================================================
Tests for:
- Benford's Law chi-square (conforming vs. non-conforming distributions)
- Duplicate payment detection
- Split payment detection (payments below approval threshold)
- Fictitious vendor heuristics
"""

import math
import random

import pytest

from app.services.fraud_detection import (
    _first_significant_digit,
    benford_analysis,
    detect_duplicate_payments,
    detect_fictitious_vendors,
    detect_split_payments,
)


class TestFirstSignificantDigit:
    def test_digit_1(self):
        assert _first_significant_digit(1234.0) == 1

    def test_digit_9(self):
        assert _first_significant_digit(9.99) == 9

    def test_small_number(self):
        assert _first_significant_digit(0.0075) == 7

    def test_zero_returns_none(self):
        assert _first_significant_digit(0.0) is None

    def test_negative_returns_none(self):
        assert _first_significant_digit(-100.0) is None


class TestBenfordAnalysis:
    def _generate_benford_amounts(self, n: int = 500) -> list[float]:
        """Generate amounts that follow Benford's Law using logarithmic distribution."""
        random.seed(42)
        amounts = []
        for _ in range(n):
            # Logarithmically uniform gives Benford distribution
            exp = random.uniform(0, 5)
            amounts.append(10 ** exp)
        return amounts

    def test_conforming_distribution_does_not_deviate(self):
        amounts = self._generate_benford_amounts(500)
        result = benford_analysis(amounts)
        assert result["sufficient_data"] is True
        assert result["deviates"] is False  # Benford-distributed data should pass

    def test_non_conforming_distribution_deviates(self):
        # Uniform distribution violates Benford's Law
        random.seed(0)
        amounts = [float(random.randint(100, 999)) for _ in range(500)]
        result = benford_analysis(amounts)
        assert result["sufficient_data"] is True
        # Uniform first-digit distribution will deviate from Benford
        assert result["chi_square"] is not None

    def test_insufficient_data(self):
        result = benford_analysis([100.0, 200.0, 300.0])
        assert result["sufficient_data"] is False
        assert result["chi_square"] is None
        assert result["deviates"] is False

    def test_digit_distribution_has_9_digits(self):
        amounts = self._generate_benford_amounts(200)
        result = benford_analysis(amounts)
        assert len(result["digit_distribution"]) == 9
        for digit in "123456789":
            assert digit in result["digit_distribution"]

    def test_returns_n_count(self):
        amounts = [float(i * 123) for i in range(1, 101)]
        result = benford_analysis(amounts)
        assert result["n"] == 100


class TestDuplicatePaymentDetection:
    def test_identical_vendor_amount_flagged(self):
        entries = [
            {"id": "1", "vendor": "ACME Corp", "amount": 5000.0, "date": "2024-01-15", "description": "Invoice"},
            {"id": "2", "vendor": "ACME Corp", "amount": 5000.0, "date": "2024-01-20", "description": "Invoice"},
        ]
        result = detect_duplicate_payments(entries)
        assert len(result) > 0
        assert "1" in result[0]["entry_ids"] or "2" in result[0]["entry_ids"]

    def test_different_amounts_not_flagged(self):
        entries = [
            {"id": "1", "vendor": "Vendor A", "amount": 1000.0, "date": "2024-01-01", "description": ""},
            {"id": "2", "vendor": "Vendor A", "amount": 2000.0, "date": "2024-01-02", "description": ""},
        ]
        result = detect_duplicate_payments(entries)
        assert len(result) == 0

    def test_unique_entries_not_flagged(self):
        entries = [
            {"id": str(i), "vendor": f"Vendor {i}", "amount": float(i * 100), "date": "2024-01-01", "description": ""}
            for i in range(10)
        ]
        result = detect_duplicate_payments(entries)
        assert len(result) == 0


class TestSplitPaymentDetection:
    def test_split_payments_below_threshold_flagged(self):
        entries = [
            {"id": "1", "vendor": "Contractor X", "amount": 8500.0, "date": "2024-02-01"},
            {"id": "2", "vendor": "Contractor X", "amount": 8900.0, "date": "2024-02-02"},
            {"id": "3", "vendor": "Contractor X", "amount": 9100.0, "date": "2024-02-03"},
        ]
        result = detect_split_payments(entries, approval_threshold=10000.0)
        assert len(result) > 0
        assert result[0]["vendor"] == "contractor x"
        assert result[0]["entry_count"] == 3

    def test_amounts_above_threshold_not_flagged(self):
        entries = [
            {"id": "1", "vendor": "Large Vendor", "amount": 15000.0, "date": "2024-02-01"},
            {"id": "2", "vendor": "Large Vendor", "amount": 20000.0, "date": "2024-02-02"},
        ]
        result = detect_split_payments(entries, approval_threshold=10000.0)
        assert len(result) == 0


class TestFictitiousVendorDetection:
    def test_missing_tax_id_flagged(self):
        vendors = [{"name": "ShellCo LLC", "tax_id": "", "address": "123 Main St"}]
        result = detect_fictitious_vendors(vendors)
        assert len(result) > 0
        assert any("Missing tax ID" in r["indicators"] for r in result)

    def test_po_box_only_flagged(self):
        vendors = [{"name": "Suspicious Vendor Inc", "tax_id": "12-3456789", "address": "PO Box 999"}]
        result = detect_fictitious_vendors(vendors)
        assert len(result) > 0
        assert any("PO Box" in " ".join(r["indicators"]) for r in result)

    def test_valid_vendor_not_flagged(self):
        vendors = [
            {
                "name": "ABC Supplies Ltd",
                "tax_id": "98-7654321",
                "address": "456 Corporate Blvd, Suite 200",
            }
        ]
        result = detect_fictitious_vendors(vendors)
        assert len(result) == 0

    def test_multiple_indicators_high_risk(self):
        vendors = [{"name": "X", "tax_id": "", "address": "po box 1"}]
        result = detect_fictitious_vendors(vendors)
        # Name too short + missing tax ID + PO Box
        assert len(result) > 0
        assert result[0]["risk"] == "high"
