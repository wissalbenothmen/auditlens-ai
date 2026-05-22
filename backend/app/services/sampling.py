from __future__ import annotations
"""
AuditLens AI — AICPA Statistical Sampling Service (UC-03)
==========================================================
Methods: MUS, Random, Stratified, Haphazard
Confidence levels: 90%, 95%, 99%
"""

import math
import random
import uuid
from typing import Optional

# Reliability factors for MUS / attributes sampling (AICPA AU-C 530)
RELIABILITY_FACTORS = {
    "90": 2.31,
    "95": 3.00,
    "99": 4.61,
}

# Normal distribution z-values for confidence levels
Z_SCORES = {
    "90": 1.645,
    "95": 1.960,
    "99": 2.576,
}


def _mus_sample_size(
    population_value: float,
    tolerable_misstatement: float,
    expected_misstatement: float,
    confidence_level: str,
) -> int:
    """Monetary Unit Sampling (AICPA AU-C 530) sample size formula."""
    rf = RELIABILITY_FACTORS.get(confidence_level, 3.00)
    sampling_interval = tolerable_misstatement / rf
    expansion_factor = 1 + (expected_misstatement / tolerable_misstatement)
    sample_size = math.ceil((population_value / sampling_interval) * expansion_factor)
    return max(sample_size, 1)


def _random_sample_size(
    population_size: int,
    confidence_level: str,
    expected_deviation_rate: float = 0.05,
    tolerable_deviation_rate: float = 0.10,
) -> int:
    """Attributes sampling (random) using AICPA formula."""
    z = Z_SCORES.get(confidence_level, 1.960)
    p = expected_deviation_rate
    q = 1 - p
    base = math.ceil((z ** 2 * p * q) / (tolerable_deviation_rate ** 2))
    # Finite population correction
    n = math.ceil(base / (1 + (base - 1) / population_size))
    return max(n, 1)


def _stratified_sample_size(
    population_size: int,
    confidence_level: str,
    num_strata: int = 3,
) -> int:
    """Proportional allocation across strata."""
    base = _random_sample_size(population_size, confidence_level)
    per_stratum = math.ceil(base / num_strata)
    return per_stratum * num_strata


def calculate_sample_size(
    method: str,
    population_size: int,
    population_value: float,
    tolerable_misstatement: float,
    expected_misstatement: float,
    confidence_level: str,
) -> int:
    if method == "mus":
        return _mus_sample_size(
            population_value, tolerable_misstatement, expected_misstatement, confidence_level
        )
    elif method == "stratified":
        return _stratified_sample_size(population_size, confidence_level)
    elif method == "haphazard":
        return max(math.ceil(population_size * 0.05), 10)
    else:  # random
        return _random_sample_size(population_size, confidence_level)


def select_sample(
    je_ids: list[uuid.UUID],
    sample_size: int,
    method: str,
    population_values: Optional[list[float]] = None,
    seed: Optional[int] = None,
) -> list[uuid.UUID]:
    """Select sample JE IDs according to the chosen method."""
    if seed is not None:
        random.seed(seed)

    n = min(sample_size, len(je_ids))

    if method == "mus" and population_values and len(population_values) == len(je_ids):
        # MUS: probability proportional to amount (PPS sampling)
        total = sum(population_values)
        if total == 0:
            return random.sample(je_ids, n)

        # Generate n systematic random dollars and find which JE they hit
        interval = total / n
        start = random.uniform(0, interval)
        selection_points = [start + i * interval for i in range(n)]

        selected: list[uuid.UUID] = []
        cumulative = 0.0
        point_idx = 0
        for je_id, value in zip(je_ids, population_values):
            cumulative += value
            while point_idx < len(selection_points) and cumulative >= selection_points[point_idx]:
                selected.append(je_id)
                point_idx += 1
        return selected[:n]

    elif method == "stratified" and population_values:
        # Simple stratification by value quintile
        pairs = sorted(zip(population_values, je_ids), key=lambda x: x[0])
        strata_size = max(len(pairs) // 3, 1)
        low = [p[1] for p in pairs[:strata_size]]
        mid = [p[1] for p in pairs[strata_size:2 * strata_size]]
        high = [p[1] for p in pairs[2 * strata_size:]]

        per_stratum = max(n // 3, 1)
        selected = (
            random.sample(low, min(per_stratum, len(low)))
            + random.sample(mid, min(per_stratum, len(mid)))
            + random.sample(high, min(n - 2 * per_stratum, len(high)))
        )
        return selected[:n]

    else:
        return random.sample(je_ids, n)
