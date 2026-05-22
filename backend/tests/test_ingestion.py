from __future__ import annotations
"""
AuditLens AI — JE Ingestion Tests (UC-01)
==========================================
Tests for:
- CSV parsing with all required columns
- Excel-like parsing
- Missing required columns returns errors
- Debit-credit imbalance generates warnings
- Weekend/after-hours flags set correctly
- JournalEntry objects built correctly
"""

import uuid
from datetime import date

import pytest

from app.services.ingestion import (
    _is_weekend,
    build_journal_entries,
    parse_csv_or_excel,
    validate_dataframe,
)
from app.services.anomaly_detection import _is_round_amount


VALID_CSV = b"""je_number,posting_date,account_code,account_name,debit,credit,description,prepared_by,document_ref
JE-001,2024-03-15,1001,Cash,1000.00,0.00,IT Services Q1,John Doe,INV-001
JE-002,2024-03-15,5001,Operating Expenses,0.00,1000.00,IT Services Q1,John Doe,INV-001
JE-003,2024-03-16,1001,Cash,500.00,0.00,Office supplies,Jane Smith,INV-002
JE-004,2024-03-16,5002,Office Supplies,0.00,500.00,Office supplies,Jane Smith,INV-002
"""

IMBALANCED_CSV = b"""je_number,posting_date,account_code,account_name,debit,credit,description,prepared_by
JE-001,2024-03-15,1001,Cash,1000.00,0.00,Test,Admin
JE-002,2024-03-15,5001,Expenses,0.00,999.00,Test,Admin
"""

MISSING_COLS_CSV = b"""je_number,posting_date
JE-001,2024-03-15
"""


class TestCSVParsing:
    def test_parse_valid_csv(self):
        df = parse_csv_or_excel(VALID_CSV, "test.csv")
        assert len(df) == 4
        assert "je_number" in df.columns
        assert "account_code" in df.columns

    def test_column_names_normalized(self):
        csv = b"JE Number,Posting Date,Account Code,Account Name,Debit,Credit\n"
        csv += b"JE-001,2024-01-01,1001,Cash,100,0\n"
        df = parse_csv_or_excel(csv, "test.csv")
        # Should be normalized to lowercase with underscores
        assert "je_number" in df.columns
        assert "posting_date" in df.columns


class TestValidateDataFrame:
    def test_valid_dataframe_no_errors(self):
        df = parse_csv_or_excel(VALID_CSV, "test.csv")
        errors = validate_dataframe(df)
        assert errors == []

    def test_missing_columns_returns_errors(self):
        df = parse_csv_or_excel(MISSING_COLS_CSV, "test.csv")
        errors = validate_dataframe(df)
        assert len(errors) > 0
        assert any("Missing required columns" in e for e in errors)


class TestBuildJournalEntries:
    def test_build_returns_correct_count(self):
        import uuid
        df = parse_csv_or_excel(VALID_CSV, "test.csv")
        engagement_id = uuid.uuid4()
        entries, warnings = build_journal_entries(df, engagement_id)
        assert len(entries) == 4

    def test_engagement_id_set_correctly(self):
        import uuid
        df = parse_csv_or_excel(VALID_CSV, "test.csv")
        engagement_id = uuid.uuid4()
        entries, _ = build_journal_entries(df, engagement_id)
        for entry in entries:
            assert entry.engagement_id == engagement_id

    def test_debit_credit_balance_ok_no_warning(self):
        df = parse_csv_or_excel(VALID_CSV, "test.csv")
        engagement_id = uuid.uuid4()
        _, warnings = build_journal_entries(df, engagement_id)
        balance_warnings = [w for w in warnings if "imbalance" in w.lower()]
        assert len(balance_warnings) == 0

    def test_imbalanced_entries_generate_warning(self):
        df = parse_csv_or_excel(IMBALANCED_CSV, "test.csv")
        engagement_id = uuid.uuid4()
        _, warnings = build_journal_entries(df, engagement_id)
        assert any("imbalance" in w.lower() for w in warnings)

    def test_weekend_posting_flag(self):
        # 2024-03-16 is a Saturday
        csv = b"je_number,posting_date,account_code,account_name,debit,credit\n"
        csv += b"JE-001,2024-03-16,1001,Cash,100,0\n"
        df = parse_csv_or_excel(csv, "test.csv")
        entries, _ = build_journal_entries(df, uuid.uuid4())
        assert entries[0].weekend_posting is True

    def test_weekday_posting_not_flagged(self):
        # 2024-03-15 is a Friday
        csv = b"je_number,posting_date,account_code,account_name,debit,credit\n"
        csv += b"JE-001,2024-03-15,1001,Cash,100,0\n"
        df = parse_csv_or_excel(csv, "test.csv")
        entries, _ = build_journal_entries(df, uuid.uuid4())
        assert entries[0].weekend_posting is False

    def test_period_derived_from_posting_date(self):
        csv = b"je_number,posting_date,account_code,account_name,debit,credit\n"
        csv += b"JE-001,2024-06-15,1001,Cash,100,0\n"
        df = parse_csv_or_excel(csv, "test.csv")
        entries, _ = build_journal_entries(df, uuid.uuid4())
        assert entries[0].period == "2024-06"

    def test_je_number_preserved(self):
        csv = b"je_number,posting_date,account_code,account_name,debit,credit\n"
        csv += b"JE-CUSTOM-999,2024-01-01,1001,Cash,100,0\n"
        df = parse_csv_or_excel(csv, "test.csv")
        entries, _ = build_journal_entries(df, uuid.uuid4())
        assert entries[0].je_number == "JE-CUSTOM-999"
