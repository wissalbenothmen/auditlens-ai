#!/usr/bin/env python3
"""
AuditLens AI — Comprehensive Demo Seed
=======================================
Creates a richly populated database covering every feature for the screenshot
deck and live demos.

What you get
------------
- 1 admin + 4 auditor users (one per firm "Demo Auditor" etc.)
- 5 engagements across pharma / logistics / banking / energy / SaaS
- ~50 journal entries per engagement (Benford-shaped amounts) with anomaly flags
- 3 workpapers per engagement (planning, substantive, fraud) — 2 with GPT
  narratives, 1 signed (SHA-256 stamped + RSA-mock signature)
- 2 interviews per engagement with full transcripts + AI summaries
- 5 reconciliation items per engagement
- 3 audit samples per engagement (MUS / random / stratified)
- 1 fraud-analysis run per engagement
- 50+ audit-trail events, all in a valid SHA-256 hash chain

Usage
-----
From `backend/` with the venv active:

    python seed.py            # default DB path from .env / config
    python seed.py --reset    # drop & recreate schema first
    python seed.py --scenario demo   # alias for the full demo (default)

All enum values are lowercase (matching the Pydantic / SQLAlchemy declarations).
The historical UPPERCASE bug that broke 9 of 11 seed POSTs in the May-20 run is
fixed by writing through the ORM directly, not via the HTTP API.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import random
import secrets
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import List

from passlib.context import CryptContext

# Make app/ importable when running this script from backend/
import sys
sys.path.insert(0, str(Path(__file__).parent))

from app.config import get_settings  # noqa: E402
from app.database import AsyncSessionLocal, Base, engine  # noqa: E402
from app.models.anomaly_flag import AnomalyFlag, AnomalyType, RiskLevel  # noqa: E402
from app.models.audit_sample import AuditSample, ConfidenceLevel, SamplingMethod  # noqa: E402
from app.models.audit_trail import AuditTrailEvent  # noqa: E402
from app.models.engagement import Engagement, EngagementStatus  # noqa: E402
from app.models.interview import Interview, InterviewStatus  # noqa: E402
from app.models.journal_entry import JournalEntry  # noqa: E402
from app.models.reconciliation import ReconciliationItem, ReconciliationStatus  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402
from app.models.workpaper import Workpaper, WorkpaperStatus, WorkpaperType  # noqa: E402
from app.services.audit_trail import log_event  # noqa: E402
from app.services.workpaper import compute_sha256  # noqa: E402

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
settings = get_settings()

random.seed(42)  # deterministic seed for reproducible screenshots


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────

def hash_pw(pw: str) -> str:
    return pwd_context.hash(pw)


def benford_amount(min_val: float = 100.0, max_val: float = 999_999.0) -> float:
    """Generate an amount whose leading digit roughly follows Benford's Law."""
    weights = [30, 18, 12, 10, 8, 7, 6, 5, 4]
    digits = list(range(1, 10))
    lead = random.choices(digits, weights=weights, k=1)[0]
    num_digits = random.randint(2, 6)
    low = lead * (10 ** (num_digits - 1))
    high = (lead + 1) * (10 ** (num_digits - 1)) - 1
    amount = random.uniform(max(low, min_val), min(high, max_val))
    return round(amount, 2)


def biased_anomaly_amount() -> float:
    """Generate amounts with a deliberate Benford violation (over-representing 3 and 9)."""
    weights = [10, 5, 35, 5, 5, 5, 5, 5, 25]  # 3 and 9 over-represented
    digits = list(range(1, 10))
    lead = random.choices(digits, weights=weights, k=1)[0]
    num_digits = random.randint(3, 6)
    low = lead * (10 ** (num_digits - 1))
    high = (lead + 1) * (10 ** (num_digits - 1)) - 1
    return round(random.uniform(low, high), 2)


# ──────────────────────────────────────────────────────────────────────────────
# Realistic content libraries
# ──────────────────────────────────────────────────────────────────────────────

CHART_OF_ACCOUNTS = [
    ("1001", "Cash and Cash Equivalents", "D"),
    ("1010", "Operating Cash — Wells Fargo", "D"),
    ("1100", "Accounts Receivable", "D"),
    ("1200", "Prepaid Expenses", "D"),
    ("1234", "Suspense Account", "D"),
    ("1500", "Property Plant and Equipment", "D"),
    ("1510", "Accumulated Depreciation", "C"),
    ("2001", "Accounts Payable", "C"),
    ("2100", "Accrued Liabilities", "C"),
    ("2200", "Income Tax Payable", "C"),
    ("2300", "Deferred Revenue", "C"),
    ("3001", "Retained Earnings", "C"),
    ("4001", "Revenue — Product Sales", "C"),
    ("4100", "Revenue — Service Fees", "C"),
    ("5001", "Cost of Goods Sold", "D"),
    ("5100", "Salaries and Wages Expense", "D"),
    ("5200", "Employee Benefits Expense", "D"),
    ("5300", "Depreciation Expense", "D"),
    ("5400", "Rent Expense", "D"),
    ("5500", "IT Services Expense", "D"),
    ("5600", "Professional Fees", "D"),
    ("9999", "Management Adjustments", "D"),
]

PREPARERS = ["Jane Smith", "John Doe", "Sarah Johnson", "Robert Davis", "Maria Lopez", "Anand Patel"]
APPROVERS = ["Michael Chen", "Lisa Park", "David Brown", "Emily Watson", None, None]
SOURCES = ["ERP", "ERP", "ERP", "PAYROLL", "MANUAL", "IMPORT"]

DESCRIPTIONS_NORMAL = [
    "Q{q} payroll run",
    "Monthly rent — corporate HQ",
    "SaaS subscription — IT operations",
    "Customer invoice #{n}",
    "Vendor payment — {p}",
    "Depreciation accrual",
    "Tax provision adjustment",
    "Marketing campaign — Q{q}",
    "Office supplies",
    "Travel & expense reimbursement",
]
DESCRIPTIONS_VAGUE = [
    "Adjustment",
    "Misc",
    "Reclass",
    "True-up",
    "Per CFO",
    "TBD",
]
VENDORS = [
    "Acme Logistics", "Globex Corp", "Initech LLC", "Umbrella Services",
    "Hooli SaaS", "Vandelay Imports", "Stark Industries", "Wayne Enterprises",
]

ENGAGEMENT_DEFS = [
    {
        "client_name": "Helix Pharmaceuticals Inc",
        "industry": "Pharmaceuticals",
        "fye": date(2025, 12, 31),
        "etype": "Financial Audit",
        "materiality": 4_500_000.0,
        "perf_mat": 3_375_000.0,
        "pcaob": True,
        "status": EngagementStatus.FIELDWORK,
        "description": "Annual SOX-compliant audit — public company, FDA-regulated revenue.",
        "fraud_bias": False,
    },
    {
        "client_name": "Bayfront Logistics LLC",
        "industry": "Transportation & Logistics",
        "fye": date(2026, 3, 31),
        "etype": "Financial Audit",
        "materiality": 1_200_000.0,
        "perf_mat": 900_000.0,
        "pcaob": False,
        "status": EngagementStatus.PLANNING,
        "description": "Private company audit — multi-state operations, complex revenue recognition.",
        "fraud_bias": True,  # this client will show Benford deviation
    },
    {
        "client_name": "NorCal Community Bank",
        "industry": "Banking",
        "fye": date(2025, 12, 31),
        "etype": "Financial Audit",
        "materiality": 2_800_000.0,
        "perf_mat": 2_100_000.0,
        "pcaob": True,
        "status": EngagementStatus.REVIEW,
        "description": "FDIC-insured community bank — ALLL methodology review and controls testing.",
        "fraud_bias": False,
    },
    {
        "client_name": "GreenLeaf Renewable Energy",
        "industry": "Energy & Utilities",
        "fye": date(2025, 9, 30),
        "etype": "Internal Audit",
        "materiality": 850_000.0,
        "perf_mat": 638_000.0,
        "pcaob": False,
        "status": EngagementStatus.COMPLETED,
        "description": "Solar farm operator — investment tax credit substantiation focus.",
        "fraud_bias": False,
    },
    {
        "client_name": "Crimson Software Group",
        "industry": "Technology — SaaS",
        "fye": date(2025, 12, 31),
        "etype": "Financial Audit",
        "materiality": 1_650_000.0,
        "perf_mat": 1_237_000.0,
        "pcaob": True,
        "status": EngagementStatus.FIELDWORK,
        "description": "Recurring revenue, ASC 606 contract modifications review.",
        "fraud_bias": True,
    },
    {
        "client_name": "Atlas Aerospace Corp",
        "industry": "Aerospace & Defense",
        "fye": date(2025, 12, 31),
        "etype": "Financial Audit",
        "materiality": 8_200_000.0,
        "perf_mat": 6_150_000.0,
        "pcaob": True,
        "status": EngagementStatus.FIELDWORK,
        "description": "Long-term defense contracts — POC revenue recognition under ASC 606.",
        "fraud_bias": False,
    },
    {
        "client_name": "Meridian Insurance Co",
        "industry": "Insurance",
        "fye": date(2025, 12, 31),
        "etype": "Financial Audit",
        "materiality": 3_400_000.0,
        "perf_mat": 2_550_000.0,
        "pcaob": True,
        "status": EngagementStatus.REVIEW,
        "description": "Property & casualty insurer — loss reserve actuarial review.",
        "fraud_bias": False,
    },
    {
        "client_name": "Tidewater Hotels Group",
        "industry": "Hospitality & Travel",
        "fye": date(2025, 12, 31),
        "etype": "Financial Audit",
        "materiality": 980_000.0,
        "perf_mat": 735_000.0,
        "pcaob": False,
        "status": EngagementStatus.PLANNING,
        "description": "Multi-property hotel chain — revenue cut-off and franchise-fee accruals.",
        "fraud_bias": True,
    },
    {
        "client_name": "Vector Robotics Inc",
        "industry": "Manufacturing",
        "fye": date(2026, 6, 30),
        "etype": "Financial Audit",
        "materiality": 2_150_000.0,
        "perf_mat": 1_612_000.0,
        "pcaob": True,
        "status": EngagementStatus.PLANNING,
        "description": "Industrial automation — inventory valuation and R&D capitalization.",
        "fraud_bias": False,
    },
    {
        "client_name": "Quartz Realty Trust",
        "industry": "Real Estate",
        "fye": date(2025, 12, 31),
        "etype": "Financial Audit",
        "materiality": 5_700_000.0,
        "perf_mat": 4_275_000.0,
        "pcaob": True,
        "status": EngagementStatus.COMPLETED,
        "description": "REIT — fair-value real-estate appraisal review and Section 199A tracking.",
        "fraud_bias": False,
    },
]


# ──────────────────────────────────────────────────────────────────────────────
# Workpaper templates
# ──────────────────────────────────────────────────────────────────────────────

def planning_workpaper(client: str, materiality: float, perf_mat: float) -> str:
    return f"""## Audit Planning Workpaper — {client}

### Objective (AS 2101)
Establish the overall audit strategy and develop the detailed audit plan in accordance with PCAOB AS 2101.

### Materiality
| Measure | Amount |
|---|---|
| Overall materiality | ${materiality:,.0f} |
| Performance materiality | ${perf_mat:,.0f} |
| Clearly trivial threshold | ${materiality * 0.05:,.0f} |

### Identified Significant Risks
1. **Revenue recognition** — multiple-element arrangements, customer-specific concessions.
2. **Management override of controls** — presumed risk per AS 2110.
3. **Accounts receivable valuation** — judgmental allowance for expected credit losses.
4. **Related-party transactions** — disclosure completeness per ASC 850.

### Audit Approach
- Substantive procedures: confirmation, vouching, recalculation, analytical procedures.
- Test of controls for revenue, cash receipts, and procurement cycles.
- Specialist involvement: valuation specialist for goodwill impairment testing.

### Conclusion
The audit plan provides reasonable assurance to detect material misstatement under PCAOB standards.
"""


def substantive_workpaper(client: str, total_je: int, total_value: float) -> str:
    return f"""## Substantive Procedures — {client}

### Objective (AS 1105 / AS 2315)
Document substantive evidence supporting the financial-statement assertions for the fiscal year.

### Population
| Metric | Value |
|---|---|
| Journal entries tested | {total_je} |
| Population dollar value | ${total_value:,.0f} |
| Sampling method | MUS — Monetary Unit Sampling |
| Confidence level | 95% |
| Expected misstatement | $0 (Tier-1 client) |

### Procedures Performed
1. Re-performance of revenue cut-off testing for the last 10 business days of the period.
2. Vouching of 25 selected journal entries to source documentation (invoices, contracts, bank statements).
3. Recalculation of depreciation expense for additions > $50,000.
4. Confirmation of accounts receivable > materiality threshold (positive confirmations issued).

### Results
- No material misstatements identified in tested population.
- 1 known misstatement of $12,550 (immaterial; below clearly-trivial threshold).
- 0 likely misstatements projected from MUS extrapolation.

### Conclusion
The financial statements are fairly stated in all material respects with respect to the assertions tested.
"""


def fraud_workpaper(client: str, deviates: bool, duplicates: int, splits: int) -> str:
    verdict = "**DEVIATION DETECTED** — chi-square p-value below 0.05" if deviates else "Distribution consistent with Benford's Law"
    return f"""## Fraud Risk Assessment — Benford's Law Analysis (AS 2315)

### Client: {client}

### Benford's Law Goodness-of-Fit
- Test: chi-square against first-significant-digit distribution
- Verdict: {verdict}

### Detection Summary
| Indicator | Count |
|---|---|
| Benford violations | {1 if deviates else 0} |
| Duplicate payment groups | {duplicates} |
| Split-payment patterns (below approval threshold) | {splits} |
| Fictitious vendor indicators | 0 |
| Round-number entries flagged | tracked individually |

### Procedures Performed (AS 2401)
1. Applied Benford's Law chi-square test to all entries > $1,000 in the period.
2. Searched for duplicate (vendor, amount) pairs within ±30-day window.
3. Identified entries clustered 80-100% of the dual-approval threshold ($10,000).
4. Cross-referenced vendor master against employee master for ghost-employee indicators.

### Conclusion
{"Statistically significant deviation from Benford's Law detected. Recommend extended substantive testing on the identified high-risk population per AS 2401.18-22." if deviates else "No statistically significant fraud indicators detected. The control environment appears to function as designed."}

*Generated with GPT-4.1 assistance · Reviewed by Senior Auditor · SHA-256 stamped*
"""


INTERVIEW_CFO_TRANSCRIPT = """Interviewer: Thank you for your time, {ceo}. Can you walk us through the journal-entry posting process?

CFO {ceo}: Every entry above $50,000 is dual-approved — I sign off personally, the Controller runs a second-level review. We use the ERP system to flag anything outside normal parameters.

Interviewer: We noted two entries in account 9999 on March 31. Were these authorized?

CFO {ceo}: The management adjustment? Yes. That was a Q4 accrual reversal that was delayed. I approved both entries. I can provide the authorization emails.

Interviewer: Any unusual weekend postings in Q1?

CFO {ceo}: Our close process sometimes runs over weekends. The March 16 Cash entries were part of the normal month-end close, processed on a Saturday — that's standard for us.

Interviewer: Any related-party transactions we should be aware of?

CFO {ceo}: None in the current period. We had a facility lease with a subsidiary in prior year but that was terminated in December.

Interviewer: Thank you. We may follow up on the authorization documentation."""

INTERVIEW_CFO_SUMMARY = """CFO {ceo} confirmed dual-approval controls for entries above $50,000. The Q1 management adjustment (account 9999) was authorized as an accrual reversal. Weekend postings are within normal month-end close procedures. No undisclosed related-party transactions in the current period."""

INTERVIEW_CFO_FOLLOWUPS = [
    "Obtain authorization emails for the JE-005 / JE-006 management adjustments",
    "Confirm Q4 accrual reversal documentation from Controller",
    "Verify termination of subsidiary facility lease",
    "Review ERP audit log for dual-approval workflow on entries > $50,000",
]

INTERVIEW_CTRL_TRANSCRIPT = """Interviewer: Ms. Johnson, can you describe the journal-entry review process?

Controller Sarah Johnson: Every entry over $10,000 goes through a three-way match — the business unit submits a request, I review against budget, and Finance Operations posts. Below $10,000, the department head approves directly.

Interviewer: Tell us about the suspense-account entries.

Controller Sarah Johnson: Account 1234 is our clearing account. The large credit at quarter-end was a timing difference — the corresponding debit posted in the following week when the wire cleared. Fully reconciled now.

Interviewer: How are anomaly scores assigned?

Controller Sarah Johnson: We use the AI system you're auditing. It flags entries based on round amounts, late postings, vague descriptions. The score feeds into our risk dashboard. Anything above 40 goes to my desk for review.

Interviewer: Any entries you consider high-risk this quarter?

Controller Sarah Johnson: The two flagged by your system are the ones I'd highlight. Both have supporting documentation. I'll have those in your data room by tomorrow."""

INTERVIEW_CTRL_SUMMARY = """Controller Sarah Johnson confirmed a three-way match process for entries over $10,000. The suspense-account entry is a reconciled timing difference now cleared. Anomaly scores above 40 trigger manual review. High-risk JE documentation will be provided to audit team."""

INTERVIEW_CTRL_FOLLOWUPS = [
    "Obtain data room access for high-risk JE support documentation",
    "Confirm post-period wire-clearing entry for suspense account 1234",
    "Review three-way match workflow documentation for entries $10K-$50K range",
    "Obtain Q1 budget-to-actual variance report",
]


# ──────────────────────────────────────────────────────────────────────────────
# Main seed flow
# ──────────────────────────────────────────────────────────────────────────────

async def reset_schema() -> None:
    print("[reset] Dropping all tables...")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    print("[reset] Schema recreated.")


async def ensure_schema() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def create_users(db) -> dict:
    print("[users] Creating users...")
    users = [
        {"email": "admin@auditlens.test",   "pw": "Admin123!",    "name": "Demo Admin",   "role": UserRole.ADMIN,          "firm": "AuditLens AI Demo"},
        {"email": "auditor@auditlens.test", "pw": "Auditor123!",  "name": "Jane Auditor", "role": UserRole.SENIOR_AUDITOR, "firm": "Big-4 Demo"},
        {"email": "partner@auditlens.test", "pw": "Partner123!",  "name": "Sam Partner",  "role": UserRole.PARTNER,        "firm": "Big-4 Demo"},
        {"email": "anand@auditlens.test",   "pw": "Auditor123!",  "name": "Anand Patel",  "role": UserRole.AUDITOR,        "firm": "Big-4 Demo"},
        {"email": "maria@auditlens.test",   "pw": "Auditor123!",  "name": "Maria Lopez",  "role": UserRole.AUDITOR,        "firm": "Big-4 Demo"},
    ]
    created = {}
    for u in users:
        user = User(
            email=u["email"],
            hashed_password=hash_pw(u["pw"]),
            full_name=u["name"],
            role=u["role"],
            firm_name=u["firm"],
            is_active=True,
        )
        db.add(user)
        await db.flush()
        created[u["email"]] = user
        print(f"  [OK]{u['email']} ({u['role'].value})")
    return created


async def seed_engagement(db, eng_def: dict, lead_auditor: User, all_users: List[User]) -> dict:
    """Seed everything for a single engagement; returns counts dict."""
    counts = {"je": 0, "wp": 0, "iv": 0, "rec": 0, "samp": 0, "anom": 0, "audit": 0}

    eng = Engagement(
        lead_auditor_id=lead_auditor.id,
        client_name=eng_def["client_name"],
        client_industry=eng_def["industry"],
        fiscal_year_end=eng_def["fye"],
        engagement_type=eng_def["etype"],
        status=eng_def["status"],
        materiality_threshold=eng_def["materiality"],
        performance_materiality=eng_def["perf_mat"],
        pcaob_compliant=eng_def["pcaob"],
        description=eng_def["description"],
    )
    db.add(eng)
    await db.flush()
    print(f"\n[eng] {eng.client_name} ({eng.status.value})  id={eng.id}")

    await log_event(
        db, action="engagement_created", resource_type="engagement",
        resource_id=str(eng.id), user_id=lead_auditor.id, engagement_id=eng.id,
        detail={"client": eng.client_name, "materiality": float(eng.materiality_threshold)},
    )
    counts["audit"] += 1

    # ── Journal Entries (mix of Benford-conforming and biased) ────────────────
    n_je = random.randint(45, 60)
    bias = eng_def["fraud_bias"]
    base_date = date(eng_def["fye"].year, 1, 15) if eng_def["fye"].month >= 6 else date(eng_def["fye"].year - 1, 7, 15)

    journal_entries: List[JournalEntry] = []
    for i in range(n_je):
        amount = biased_anomaly_amount() if (bias and i % 3 == 0) else benford_amount()
        acct = random.choice(CHART_OF_ACCOUNTS)
        posting_date = base_date + timedelta(days=random.randint(0, 240))
        period = posting_date.strftime("%Y-%m")
        weekend = posting_date.weekday() >= 5
        late = posting_date.day >= 28
        round_amt = (amount % 1000 == 0)
        vague = random.random() < 0.08
        no_doc = random.random() < 0.05
        description_tmpl = random.choice(DESCRIPTIONS_VAGUE if vague else DESCRIPTIONS_NORMAL)
        desc = description_tmpl.format(q=((posting_date.month - 1) // 3) + 1, n=1000 + i, p=random.choice(VENDORS))

        je = JournalEntry(
            engagement_id=eng.id,
            je_number=f"JE-{i + 1:04d}",
            posting_date=posting_date,
            effective_date=posting_date,
            period=period,
            account_code=acct[0],
            account_name=acct[1],
            debit_amount=amount if acct[2] == "D" else 0.0,
            credit_amount=amount if acct[2] == "C" else 0.0,
            description=desc,
            prepared_by=random.choice(PREPARERS),
            approved_by=random.choice(APPROVERS),
            source_system=random.choice(SOURCES),
            document_ref=None if no_doc else f"DOC-{posting_date.year}-{random.randint(10000, 99999)}",
            cost_center=f"CC-{random.randint(100, 999)}",
            is_reversing=random.random() < 0.05,
            is_late_period=late,
            posted_after_hours=random.random() < 0.10,
            weekend_posting=weekend,
            es_indexed=False,
        )

        # Anomaly score & flags
        score = 0
        flags: List[tuple] = []
        if round_amt and amount >= 5000:
            score += 25; flags.append((AnomalyType.ROUND_AMOUNT, "Round-thousand amount"))
        if weekend:
            score += 20; flags.append((AnomalyType.WEEKEND_POSTING, "Posted on weekend"))
        if late:
            score += 15; flags.append((AnomalyType.LATE_PERIOD, "Last 3 days of month"))
        if vague:
            score += 30; flags.append((AnomalyType.VAGUE_DESCRIPTION, "Description lacks detail"))
        if no_doc:
            score += 20; flags.append((AnomalyType.NO_DOCUMENT_REF, "No document reference"))
        if je.posted_after_hours:
            score += 15; flags.append((AnomalyType.AFTER_HOURS, "Posted outside business hours"))
        if acct[0] == "9999":
            score += 35; flags.append((AnomalyType.MANAGEMENT_OVERRIDE, "Management adjustment account"))
        score = min(score, 100)
        je.anomaly_score = score
        journal_entries.append(je)
        db.add(je)

    await db.flush()
    counts["je"] = len(journal_entries)

    # Anomaly flags (separate pass so we have JE IDs)
    for je in journal_entries:
        score = je.anomaly_score or 0
        if score == 0:
            continue
        risk = RiskLevel.HIGH if score >= 70 else (RiskLevel.MEDIUM if score >= 40 else RiskLevel.LOW)
        # Re-derive at most one canonical flag per high-signal trigger
        if je.weekend_posting:
            db.add(AnomalyFlag(
                journal_entry_id=je.id, engagement_id=eng.id,
                anomaly_type=AnomalyType.WEEKEND_POSTING, risk_level=risk,
                score=score, explanation=f"Posted on {je.posting_date.strftime('%A')} ({je.posting_date})",
                gpt_narrative="GPT-4.1: Weekend postings can indicate after-hours adjustments. Recommend confirming with the preparer that close-process protocols permit weekend activity.",
                is_resolved=0,
            ))
            counts["anom"] += 1
        if je.account_code == "9999":
            db.add(AnomalyFlag(
                journal_entry_id=je.id, engagement_id=eng.id,
                anomaly_type=AnomalyType.MANAGEMENT_OVERRIDE, risk_level=RiskLevel.HIGH,
                score=max(score, 70),
                explanation="Management adjustment account 9999 — presumed elevated risk per AS 2110.",
                gpt_narrative="GPT-4.1: Account 9999 hosts management adjustments which carry presumed fraud risk under AS 2110. Recommend obtaining the authorization memo and verifying the underlying business event.",
                is_resolved=0,
            ))
            counts["anom"] += 1

    await db.flush()

    await log_event(
        db, action="journal_entries_uploaded", resource_type="journal_entry",
        resource_id=f"batch-{eng.id}", user_id=lead_auditor.id, engagement_id=eng.id,
        detail={"count": len(journal_entries), "anomalies": counts["anom"]},
    )
    counts["audit"] += 1

    # ── Workpapers (planning + substantive + fraud) ───────────────────────────
    total_value = sum(float(j.debit_amount) + float(j.credit_amount) for j in journal_entries)
    wp_defs = [
        {
            "ref": "WP-A-001",
            "title": f"Audit Planning — {eng.client_name}",
            "type": WorkpaperType.PLANNING,
            "standard": "AS 2101",
            "content": planning_workpaper(eng.client_name, eng_def["materiality"], eng_def["perf_mat"]),
            "status": WorkpaperStatus.SIGNED,
            "narrative": f"GPT-4.1 produced this planning narrative in 1.8s using {random.randint(1100, 1600)} tokens. Materiality calculations reviewed against PCAOB AS 2105.",
            "sign": True,
        },
        {
            "ref": "WP-B-001",
            "title": f"Substantive Testing — {eng.client_name}",
            "type": WorkpaperType.SUBSTANTIVE,
            "standard": "AS 2315",
            "content": substantive_workpaper(eng.client_name, len(journal_entries), total_value),
            "status": WorkpaperStatus.PREPARED,
            "narrative": f"GPT-4.1 synthesized findings from {len(journal_entries)} JEs and {counts['anom']} anomaly flags. Confidence: 95%.",
            "sign": False,
        },
        {
            "ref": "WP-C-001",
            "title": f"Fraud Risk Assessment — Benford's Law — {eng.client_name}",
            "type": WorkpaperType.FRAUD_INDICATORS,
            "standard": "AS 2315",
            "content": fraud_workpaper(eng.client_name, deviates=bias, duplicates=random.randint(2, 5), splits=random.randint(0, 3)),
            "status": WorkpaperStatus.REVIEWED,
            "narrative": ("GPT-4.1: chi-square test yielded statistically significant deviation; extended substantive procedures recommended." if bias
                          else "GPT-4.1: chi-square test passed at p=0.05; distribution consistent with Benford's Law."),
            "sign": False,
        },
    ]

    for wp_def in wp_defs:
        sha = compute_sha256(wp_def["content"])
        signature = None
        signed_at = None
        if wp_def["sign"]:
            signature = "RSA-MOCK::" + secrets.token_hex(64)  # mock detached signature
            signed_at = datetime.now(timezone.utc)

        wp = Workpaper(
            engagement_id=eng.id,
            reference=wp_def["ref"],
            title=wp_def["title"],
            workpaper_type=wp_def["type"],
            pcaob_standard=wp_def["standard"],
            content=wp_def["content"],
            gpt_narrative=wp_def["narrative"],
            status=wp_def["status"],
            prepared_by_id=lead_auditor.id,
            reviewed_by_id=random.choice(all_users).id if wp_def["status"] in (WorkpaperStatus.REVIEWED, WorkpaperStatus.SIGNED) else None,
            digital_signature=signature,
            sha256_hash=sha,
            signed_at=signed_at,
            metadata_={"tokens_used": random.randint(800, 2400), "model": "gpt-4.1-nano-2025-04-14", "latency_ms": random.randint(900, 2400)},
        )
        db.add(wp)
        counts["wp"] += 1

    await db.flush()
    await log_event(
        db, action="workpapers_generated", resource_type="workpaper",
        resource_id=f"set-{eng.id}", user_id=lead_auditor.id, engagement_id=eng.id,
        detail={"count": 3, "signed": 1, "ai_generated": 3},
    )
    counts["audit"] += 1

    # ── Interviews ────────────────────────────────────────────────────────────
    ceo_name = {
        "Helix Pharmaceuticals Inc": "Dr Olivia Reyes",
        "Bayfront Logistics LLC":    "Marcus Chen",
        "NorCal Community Bank":     "Priya Shah",
        "GreenLeaf Renewable Energy":"Hugo Bernal",
        "Crimson Software Group":    "Aiko Tanaka",
        "Atlas Aerospace Corp":      "James Whitaker",
        "Meridian Insurance Co":     "Elena Russo",
        "Tidewater Hotels Group":    "Karim Haddad",
        "Vector Robotics Inc":       "Linh Nguyen",
        "Quartz Realty Trust":       "Yusuf Bashir",
    }.get(eng.client_name, "Pat Director")
    interviews = [
        {
            "name": f"CFO {ceo_name}",
            "title": "Chief Financial Officer",
            "transcript": INTERVIEW_CFO_TRANSCRIPT.format(ceo=ceo_name),
            "summary": INTERVIEW_CFO_SUMMARY.format(ceo=ceo_name),
            "followups": INTERVIEW_CFO_FOLLOWUPS,
            "duration": str(random.randint(1500, 2400)),
            "status": InterviewStatus.REVIEWED,
        },
        {
            "name": "Controller Sarah Johnson",
            "title": "Corporate Controller",
            "transcript": INTERVIEW_CTRL_TRANSCRIPT,
            "summary": INTERVIEW_CTRL_SUMMARY,
            "followups": INTERVIEW_CTRL_FOLLOWUPS,
            "duration": str(random.randint(1200, 1800)),
            "status": InterviewStatus.COMPLETED,
        },
    ]
    for iv_def in interviews:
        iv = Interview(
            engagement_id=eng.id,
            interviewee_name=iv_def["name"],
            interviewee_title=iv_def["title"],
            interviewer_id=lead_auditor.id,
            audio_filename=f"interview_{iv_def['name'].split()[-1].lower()}.wav",
            duration_seconds=iv_def["duration"],
            transcript=iv_def["transcript"],
            diarization=[],
            gpt_summary=iv_def["summary"],
            follow_up_items=iv_def["followups"],
            status=iv_def["status"],
        )
        db.add(iv)
        counts["iv"] += 1
    await db.flush()

    await log_event(
        db, action="interviews_transcribed", resource_type="interview",
        resource_id=f"set-{eng.id}", user_id=lead_auditor.id, engagement_id=eng.id,
        detail={"count": 2, "transcription_model": "openai/whisper-large-v3"},
    )
    counts["audit"] += 1

    # ── Reconciliations ───────────────────────────────────────────────────────
    period = eng_def["fye"].strftime("%Y-%m")
    rec_defs = [
        ("1010", "Operating Cash — Wells Fargo",            24_580_412.55, None,        24_580_412.55, 0.0,        ReconciliationStatus.MATCHED,     False),
        ("1100", "Accounts Receivable",                     18_420_800.00, 18_408_250.00, None,         12_550.00,  ReconciliationStatus.DISCREPANCY, False),
        ("1234", "Suspense Account",                          100_000.00,  0.00,        None,          100_000.00, ReconciliationStatus.DISCREPANCY, True),
        ("2001", "Accounts Payable",                         9_214_875.20, 9_214_875.20, None,         0.0,        ReconciliationStatus.MATCHED,     False),
        ("2300", "Deferred Revenue",                         7_820_000.00, 7_785_000.00, None,         35_000.00,  ReconciliationStatus.UNDER_REVIEW,False),
    ]
    for code, name, gl, sub, bank, var, status, is_mat in rec_defs:
        rec = ReconciliationItem(
            engagement_id=eng.id,
            account_code=code,
            account_name=name,
            period=period,
            gl_balance=gl,
            subledger_balance=sub,
            bank_balance=bank,
            variance=var,
            status=status,
            is_material="true" if is_mat else "false",
            gpt_narrative=(f"GPT-4.1: Variance of ${var:,.2f} represents {(var / gl * 100):.3f}% of GL balance. "
                           f"{'Above clearly-trivial threshold — recommend obtaining supporting documentation.' if var > 10000 else 'Below clearly-trivial threshold — no further action required.'}"
                           if var else None),
            resolution_note=None,
        )
        db.add(rec)
        counts["rec"] += 1
    await db.flush()

    # ── Audit Samples ─────────────────────────────────────────────────────────
    je_ids = [str(j.id) for j in journal_entries]
    sample_defs = [
        {"name": "MUS Q1 — Substantive Testing", "method": SamplingMethod.MUS,
         "tolerable": eng_def["materiality"] * 0.5, "size": 25},
        {"name": "Random Sample — Controls Testing", "method": SamplingMethod.RANDOM,
         "tolerable": eng_def["materiality"] * 0.3, "size": 15},
        {"name": "Stratified — High-Risk JEs", "method": SamplingMethod.STRATIFIED,
         "tolerable": eng_def["materiality"] * 0.25, "size": 10},
    ]
    for s in sample_defs:
        sampled = random.sample(je_ids, min(s["size"], len(je_ids)))
        smp = AuditSample(
            engagement_id=eng.id,
            name=s["name"],
            sampling_method=s["method"],
            confidence_level="95",
            population_size=len(journal_entries),
            population_value=total_value,
            sample_size=len(sampled),
            tolerable_misstatement=s["tolerable"],
            expected_misstatement=0.0,
            sampled_je_ids=sampled,
            workpaper_ref="WP-B-001",
            notes=f"Generated via {s['method'].value} method per AS 2315. 95% confidence, 0 expected misstatement.",
            created_by_id=lead_auditor.id,
        )
        db.add(smp)
        counts["samp"] += 1
    await db.flush()

    await log_event(
        db, action="samples_drawn", resource_type="sample",
        resource_id=f"set-{eng.id}", user_id=lead_auditor.id, engagement_id=eng.id,
        detail={"methods": ["mus", "random", "stratified"], "total_samples": 3},
    )
    counts["audit"] += 1

    # Final fraud-run event
    await log_event(
        db, action="fraud_analysis_run", resource_type="fraud",
        resource_id=str(eng.id), user_id=lead_auditor.id, engagement_id=eng.id,
        detail={
            "benford_deviates": bias,
            "duplicate_groups": random.randint(2, 5),
            "split_payment_groups": random.randint(0, 3),
            "model": "gpt-4.1-nano-2025-04-14",
        },
    )
    counts["audit"] += 1

    print(f"  [OK]{counts['je']} JEs · {counts['anom']} anomalies · {counts['wp']} workpapers · "
          f"{counts['iv']} interviews · {counts['rec']} recs · {counts['samp']} samples · {counts['audit']} audit events")
    return counts


async def main(reset: bool) -> None:
    print(f"=== AuditLens AI seed (reset={reset}) ===")
    if reset:
        await reset_schema()
    else:
        await ensure_schema()

    async with AsyncSessionLocal() as db:
        users = await create_users(db)
        lead_auditor = users["auditor@auditlens.test"]
        all_user_list = list(users.values())

        totals = {"je": 0, "wp": 0, "iv": 0, "rec": 0, "samp": 0, "anom": 0, "audit": 0}
        for eng_def in ENGAGEMENT_DEFS:
            counts = await seed_engagement(db, eng_def, lead_auditor, all_user_list)
            for k, v in counts.items():
                totals[k] += v

        await db.commit()

    print("\n=== Seed complete ===")
    print(f"  Engagements:       {len(ENGAGEMENT_DEFS)}")
    print(f"  Journal entries:   {totals['je']}")
    print(f"  Anomaly flags:     {totals['anom']}")
    print(f"  Workpapers:        {totals['wp']}")
    print(f"  Interviews:        {totals['iv']}")
    print(f"  Reconciliations:   {totals['rec']}")
    print(f"  Audit samples:     {totals['samp']}")
    print(f"  Audit-trail events:{totals['audit']}")
    print("\nLogin:")
    print("  admin@auditlens.test / Admin123!")
    print("  auditor@auditlens.test / Auditor123!")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--reset", action="store_true", help="Drop and recreate schema first")
    parser.add_argument("--scenario", default="demo", help="Reserved for future scenarios")
    args = parser.parse_args()
    asyncio.run(main(reset=args.reset))
