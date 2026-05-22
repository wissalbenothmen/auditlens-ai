"""Phase B + C tests for AuditLens — management inquiry audit + management-letter PDF."""
from __future__ import annotations

import os
import uuid
from datetime import date, datetime

import pytest


pytestmark = pytest.mark.asyncio


@pytest.fixture(autouse=True)
def _mock_fraud_gpt():
    os.environ["MOCK_FRAUD_GPT"] = "true"
    yield
    os.environ.pop("MOCK_FRAUD_GPT", None)


# ---- unit tests --------------------------------------------------------


async def test_risk_signal_extraction_and_tone():
    from app.services.management_inquiry_analyzer import (
        detect_risk_signals,
        extract_voice_entities,
        detect_missing_related_parties,
        extract_voice_amounts,
        detect_je_contradictions,
        compute_tone_score,
        ManagementInquiryAnalyzer,
    )

    transcript = (
        "Look, I approved that entry even though revenue wasn't booked yet — we needed "
        "to hit Q4 numbers. There's a side deal with Acme Industries that's "
        "off-balance-sheet. The system lets us post without approval. We're under "
        "pressure to book that $4,500,000 deal before year-end."
    )

    signals = detect_risk_signals(transcript)
    assert "override_admission" in signals
    assert "pressure_incentive" in signals
    assert "unusual_transaction" in signals
    assert "control_bypass" in signals

    entities = extract_voice_entities(transcript)
    assert any("Acme Industries" in e for e in entities)

    # Engagement has no Acme on file → missing related party
    declared = [{"entity_name": "Beta Holdings", "relationship_type": "Subsidiary"}]
    missing = detect_missing_related_parties(entities, declared)
    assert any("acme" in m["voice_entity"].lower() for m in missing)

    amounts = extract_voice_amounts(transcript)
    assert 4500000.0 in amounts

    # JE only has $1,000,000 — voice $4.5M doesn't match → contradiction
    je_contra = detect_je_contradictions(
        amounts,
        [{"debit_amount": 1000000.0, "credit_amount": 0.0}],
    )
    assert je_contra

    tone = compute_tone_score(signals, ineffective_controls=2)
    assert tone["score"] < 50
    assert tone["band"] in {"high", "critical"}

    analyzer = ManagementInquiryAnalyzer()
    result = await analyzer.analyze(
        transcript,
        engagement={"id": "e1", "client_name": "Test Co"},
        control_tests=[
            {"effectiveness": "ineffective", "deficiency_type": "significant_deficiency"},
        ],
        related_parties=declared,
        journal_entries=[{"debit_amount": 1000000.0, "credit_amount": 0.0}],
    )
    assert result["mode"] == "deterministic"
    severities = {tp["severity"] for tp in result["talking_points"]}
    assert "critical" in severities


async def test_clean_interview_returns_summary():
    from app.services.management_inquiry_analyzer import ManagementInquiryAnalyzer
    analyzer = ManagementInquiryAnalyzer()
    result = await analyzer.analyze(
        "Standard inquiry. All controls operating as designed. No concerns.",
        engagement={"id": "e1"},
        control_tests=[],
        related_parties=[],
        journal_entries=[],
    )
    topics = {tp["topic"] for tp in result["talking_points"]}
    assert "summary" in topics
    assert result["tone"]["score"] == 100


async def test_empty_transcript_no_transcript_mode():
    from app.services.management_inquiry_analyzer import ManagementInquiryAnalyzer
    analyzer = ManagementInquiryAnalyzer()
    result = await analyzer.analyze("", {}, [], [], [])
    assert result["mode"] == "no_transcript"


# ---- endpoint tests --------------------------------------------------------


async def _seed_engagement_and_interview(
    db_session, auditor_user, transcript: str,
    add_related_party: bool = False, add_je: bool = False,
):
    from app.models.engagement import Engagement
    from app.models.interview import Interview, InterviewStatus
    from app.models.related_party import RelatedParty
    from app.models.journal_entry import JournalEntry

    eng = Engagement(
        id=uuid.uuid4(),
        client_name=f"Test Client {uuid.uuid4().hex[:5]}",
        fiscal_year_end=date(2025, 12, 31),
        lead_auditor_id=auditor_user.id,
    )
    db_session.add(eng)
    await db_session.flush()

    if add_related_party:
        db_session.add(RelatedParty(
            engagement_id=eng.id,
            entity_name="Beta Holdings",
            relationship_type="Subsidiary",
            transaction_description="Intercompany services",
            transaction_amount=100000,
        ))

    if add_je:
        db_session.add(JournalEntry(
            engagement_id=eng.id,
            je_number=f"JE-{uuid.uuid4().hex[:5]}",
            posting_date=date(2025, 11, 15),
            period="2025-11",
            account_code="40000",
            account_name="Revenue",
            debit_amount=0.0,
            credit_amount=1000000.0,
            description="Test revenue entry",
        ))

    interview = Interview(
        id=uuid.uuid4(),
        engagement_id=eng.id,
        interviewee_name="John Doe",
        interviewee_title="CFO",
        interviewer_id=auditor_user.id,
        transcript=transcript,
        status=InterviewStatus.TRANSCRIBED,
    )
    db_session.add(interview)
    await db_session.commit()
    return eng, interview


async def test_mgmt_inquiry_audit_endpoint(async_client, db_session, auditor_user, auditor_token):
    transcript = (
        "I approved that entry even though revenue wasn't booked yet — we needed to "
        "hit Q4 numbers. Side deal with Acme Industries that's off-balance-sheet. "
        "We're booking that $4,500,000 deal."
    )
    eng, interview = await _seed_engagement_and_interview(
        db_session, auditor_user, transcript, add_related_party=True, add_je=True,
    )
    res = await async_client.post(
        f"/api/v1/interviews/{interview.id}/mgmt-inquiry-audit",
        headers={"Authorization": f"Bearer {auditor_token}"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["mode"] == "deterministic"
    assert "override_admission" in body["risk_signals"]
    assert "unusual_transaction" in body["risk_signals"]
    # Voice mentions Acme Industries but only Beta Holdings is declared → missing
    assert any("acme" in m["voice_entity"].lower() for m in body["missing_related_parties"])
    # Voice cites $4.5M; JE has $1M → contradiction
    assert body["je_contradictions"]


async def test_mgmt_letter_pdf_renders(async_client, db_session, auditor_user, auditor_token):
    transcript = "Standard discussion of controls. No concerns identified."
    eng, interview = await _seed_engagement_and_interview(db_session, auditor_user, transcript)
    pdf = await async_client.get(
        f"/api/v1/interviews/{interview.id}/mgmt-letter.pdf",
        headers={"Authorization": f"Bearer {auditor_token}"},
    )
    assert pdf.status_code == 200, pdf.text
    assert pdf.headers["content-type"].startswith("application/pdf")
    assert pdf.content[:4] == b"%PDF"
    assert "auditlens-mgmt-letter-" in pdf.headers.get("content-disposition", "")
    assert pdf.headers.get("x-auditlens-mode") == "deterministic"


async def test_mgmt_inquiry_audit_unknown_interview_404(async_client, auditor_token):
    res = await async_client.post(
        "/api/v1/interviews/00000000-0000-0000-0000-000000000000/mgmt-inquiry-audit",
        headers={"Authorization": f"Bearer {auditor_token}"},
    )
    assert res.status_code == 404
