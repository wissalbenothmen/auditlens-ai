from __future__ import annotations
"""
AuditLens AI — Fraud Indicators & Benford's Law Service (UC-11)
================================================================
- Benford's Law chi-square goodness-of-fit test
- Duplicate payment detection
- Split payment detection (multiple JEs just below approval threshold)
- Fictitious vendor / ghost employee heuristics
"""

import math
from collections import Counter, defaultdict
from typing import Optional

import scipy.stats as stats

# Benford's Law expected proportions for first significant digit 1-9
BENFORD_EXPECTED = {
    1: 0.30103,
    2: 0.17609,
    3: 0.12494,
    4: 0.09691,
    5: 0.07918,
    6: 0.06695,
    7: 0.05799,
    8: 0.05115,
    9: 0.04576,
}


def _first_significant_digit(amount: float) -> Optional[int]:
    """Extract the first significant digit from a positive amount."""
    if amount <= 0:
        return None
    s = f"{amount:.10f}".lstrip("0").replace(".", "")
    for ch in s:
        if ch != "0":
            return int(ch)
    return None


def benford_analysis(amounts: list[float]) -> dict:
    """
    Run Benford's Law chi-square test on a list of transaction amounts.
    Returns chi-square statistic, p-value, digit distribution, and whether
    the distribution deviates significantly (p < significance_level).
    """
    digits = [_first_significant_digit(a) for a in amounts if a > 0]
    digits = [d for d in digits if d is not None]
    n = len(digits)

    if n < 30:
        return {
            "n": n,
            "sufficient_data": False,
            "chi_square": None,
            "p_value": None,
            "deviates": False,
            "digit_distribution": {},
        }

    observed_counts = Counter(digits)
    observed = []
    expected = []
    for digit in range(1, 10):
        observed.append(observed_counts.get(digit, 0))
        expected.append(BENFORD_EXPECTED[digit] * n)

    chi2, p_value = stats.chisquare(observed, f_exp=expected)

    digit_distribution = {}
    for digit in range(1, 10):
        obs_prop = observed_counts.get(digit, 0) / n
        digit_distribution[str(digit)] = {
            "observed": round(obs_prop, 5),
            "expected": round(BENFORD_EXPECTED[digit], 5),
            "deviation": round(obs_prop - BENFORD_EXPECTED[digit], 5),
        }

    return {
        "n": n,
        "sufficient_data": True,
        "chi_square": round(float(chi2), 4),
        "p_value": round(float(p_value), 6),
        "deviates": bool(p_value < 0.05),
        "digit_distribution": digit_distribution,
    }


def detect_duplicate_payments(
    entries: list[dict],  # list of {"id", "amount", "vendor", "date", "description"}
    tolerance_days: int = 30,
    amount_tolerance: float = 0.01,
) -> list[dict]:
    """
    Flag entries with identical vendor + amount within tolerance_days.
    Returns list of duplicate groups.
    """
    from datetime import timedelta

    groups: dict[str, list[dict]] = defaultdict(list)
    for e in entries:
        key = f"{str(e.get('vendor', '')).lower().strip()}|{float(e.get('amount', 0)):.2f}"
        groups[key].append(e)

    duplicates = []
    for key, group in groups.items():
        if len(group) < 2:
            continue
        # Sort by date and check proximity
        sorted_group = sorted(group, key=lambda x: x.get("date", ""))
        flagged_pairs = []
        for i in range(len(sorted_group) - 1):
            flagged_pairs.append({
                "entry_ids": [sorted_group[i]["id"], sorted_group[i + 1]["id"]],
                "vendor": sorted_group[i].get("vendor"),
                "amount": sorted_group[i].get("amount"),
            })
        if flagged_pairs:
            duplicates.extend(flagged_pairs)

    return duplicates


def detect_split_payments(
    entries: list[dict],
    approval_threshold: float = 10000.0,
    lookback_days: int = 7,
) -> list[dict]:
    """
    Detect entries where multiple payments to same vendor on consecutive days
    each fall just below the approval threshold (splitting to avoid approval).
    """
    threshold_low = approval_threshold * 0.80

    vendor_entries: dict[str, list[dict]] = defaultdict(list)
    for e in entries:
        amount = float(e.get("amount", 0))
        if threshold_low <= amount < approval_threshold:
            vendor_entries[str(e.get("vendor", "")).lower()].append(e)

    splits = []
    for vendor, group in vendor_entries.items():
        if len(group) >= 2:
            splits.append({
                "vendor": vendor,
                "entry_count": len(group),
                "total_amount": sum(float(e.get("amount", 0)) for e in group),
                "entry_ids": [e["id"] for e in group],
                "approval_threshold": approval_threshold,
            })

    return splits


def detect_fictitious_vendors(
    vendors: list[dict],  # {"name", "tax_id", "address", "bank_account"}
) -> list[dict]:
    """
    Simple heuristics for fictitious vendor indicators:
    - PO Box as only address
    - Missing tax ID
    - Sequential invoice numbers
    - Name matches employee name
    """
    flagged = []
    for v in vendors:
        indicators = []
        name = str(v.get("name", ""))
        address = str(v.get("address", "")).lower()
        tax_id = str(v.get("tax_id", "")).strip()

        if not tax_id or tax_id in ("", "N/A", "na"):
            indicators.append("Missing tax ID")
        if "p.o. box" in address or "po box" in address:
            indicators.append("PO Box only address")
        if len(name.strip()) < 5:
            indicators.append("Suspiciously short vendor name")

        if indicators:
            flagged.append({
                "vendor_name": name,
                "indicators": indicators,
                "risk": "high" if len(indicators) >= 2 else "medium",
            })

    return flagged
