from __future__ import annotations
"""
AuditLens AI — AICPA Sampling Unit Tests (UC-03)
=================================================
Tests for:
- MUS sample size formula
- Random attributes sampling
- Stratified allocation
- Haphazard (5% of population)
- PPS selection algorithm
- Confidence level differences
"""

import uuid

import pytest

from app.services.sampling import calculate_sample_size, select_sample


class TestSampleSizeCalculation:
    def test_mus_basic(self):
        n = calculate_sample_size(
            method="mus",
            population_size=1000,
            population_value=10_000_000.0,
            tolerable_misstatement=500_000.0,
            expected_misstatement=0.0,
            confidence_level="95",
        )
        assert n > 0
        assert isinstance(n, int)

    def test_mus_larger_expected_misstatement_increases_size(self):
        base = calculate_sample_size("mus", 1000, 10_000_000, 500_000, 0, "95")
        larger = calculate_sample_size("mus", 1000, 10_000_000, 500_000, 100_000, "95")
        assert larger >= base

    def test_higher_confidence_increases_mus_size(self):
        n_95 = calculate_sample_size("mus", 1000, 10_000_000, 500_000, 0, "95")
        n_99 = calculate_sample_size("mus", 1000, 10_000_000, 500_000, 0, "99")
        assert n_99 >= n_95

    def test_random_sample_size_positive(self):
        n = calculate_sample_size(
            method="random",
            population_size=5000,
            population_value=1_000_000.0,
            tolerable_misstatement=50_000.0,
            expected_misstatement=0.0,
            confidence_level="95",
        )
        assert n > 0

    def test_stratified_divides_into_strata(self):
        n_random = calculate_sample_size("random", 600, 1_000_000, 50_000, 0, "95")
        n_strat = calculate_sample_size("stratified", 600, 1_000_000, 50_000, 0, "95")
        # Stratified should be divisible by 3 (3 strata)
        assert n_strat % 3 == 0

    def test_haphazard_is_five_percent(self):
        n = calculate_sample_size("haphazard", 200, 1_000_000, 50_000, 0, "95")
        # 5% of 200 = 10
        assert n == 10

    def test_haphazard_minimum_10(self):
        n = calculate_sample_size("haphazard", 50, 100_000, 10_000, 0, "95")
        assert n >= 10


class TestSampleSelection:
    def _make_ids(self, n: int) -> list[uuid.UUID]:
        return [uuid.uuid4() for _ in range(n)]

    def test_random_returns_correct_count(self):
        ids = self._make_ids(100)
        sampled = select_sample(ids, 20, "random", seed=42)
        assert len(sampled) == 20

    def test_random_sample_is_subset(self):
        ids = self._make_ids(100)
        sampled = select_sample(ids, 20, "random", seed=99)
        assert all(s in ids for s in sampled)

    def test_no_duplicates_in_sample(self):
        ids = self._make_ids(100)
        sampled = select_sample(ids, 50, "random", seed=7)
        assert len(set(sampled)) == len(sampled)

    def test_mus_selection_uses_amounts(self):
        ids = self._make_ids(50)
        amounts = [float(i * 100) for i in range(1, 51)]
        sampled = select_sample(ids, 10, "mus", population_values=amounts, seed=5)
        assert 0 < len(sampled) <= 10

    def test_stratified_selection(self):
        ids = self._make_ids(90)
        amounts = [float(i) for i in range(1, 91)]
        sampled = select_sample(ids, 9, "stratified", population_values=amounts, seed=3)
        assert len(sampled) == 9

    def test_sample_size_capped_at_population(self):
        ids = self._make_ids(5)
        sampled = select_sample(ids, 20, "random", seed=1)
        assert len(sampled) == 5

    def test_reproducible_with_same_seed(self):
        ids = self._make_ids(100)
        s1 = select_sample(ids, 20, "random", seed=42)
        s2 = select_sample(ids, 20, "random", seed=42)
        assert s1 == s2

    def test_different_seeds_different_samples(self):
        ids = self._make_ids(100)
        s1 = select_sample(ids, 20, "random", seed=1)
        s2 = select_sample(ids, 20, "random", seed=2)
        assert s1 != s2
