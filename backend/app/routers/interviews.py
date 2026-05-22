"""AuditLens AI — Interview transcription router (UC-13)."""
from __future__ import annotations

import uuid
from typing import Annotated, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_auditor
from app.models.interview import Interview, InterviewStatus
from app.models.user import User
from app.models.engagement import Engagement
from app.models.control_test import ControlTest
from app.models.related_party import RelatedParty
from app.models.journal_entry import JournalEntry
from app.services.voice_transcription import generate_interview_summary, transcribe_audio
from app.services.management_inquiry_analyzer import ManagementInquiryAnalyzer
from app.services.management_letter_pdf_service import (
    render_management_letter_pdf, safe_pdf_filename,
)

router = APIRouter(prefix="/interviews", tags=["Interviews"])


class InterviewResponse(BaseModel):
    id: uuid.UUID
    engagement_id: uuid.UUID
    interviewee_name: str
    interviewee_title: str
    status: str
    transcript: Optional[str]
    gpt_summary: Optional[str]
    follow_up_items: Optional[List[str]]
    created_at: str

    model_config = {"from_attributes": True}

    @classmethod
    def from_orm(cls, i: Interview) -> "InterviewResponse":
        return cls(
            id=i.id,
            engagement_id=i.engagement_id,
            interviewee_name=i.interviewee_name,
            interviewee_title=i.interviewee_title,
            status=i.status.value,
            transcript=i.transcript,
            gpt_summary=i.gpt_summary,
            follow_up_items=i.follow_up_items,
            created_at=i.created_at.isoformat() if i.created_at else "",
        )


@router.post("/upload", response_model=InterviewResponse, status_code=status.HTTP_201_CREATED)
async def upload_interview(
    engagement_id: uuid.UUID = Form(...),
    interviewee_name: str = Form(...),
    interviewee_title: str = Form(default=""),
    language: str = Form(default="en"),
    file: UploadFile = File(...),
    current_user: User = Depends(require_auditor),
    db: AsyncSession = Depends(get_db),
) -> InterviewResponse:
    """UC-13: Upload audio, transcribe with Whisper v3, generate GPT summary."""
    audio_bytes = await file.read()

    # Transcribe
    transcription_result = await transcribe_audio(
        audio_bytes=audio_bytes,
        filename=file.filename or "interview.wav",
        language=language,
    )

    transcript_text = transcription_result.get("transcript", "")
    diarization = transcription_result.get("diarization", [])

    # GPT summary
    summary_result = await generate_interview_summary(
        transcript=transcript_text,
        interviewee_name=interviewee_name,
        interviewee_title=interviewee_title,
    )

    interview = Interview(
        engagement_id=engagement_id,
        interviewee_name=interviewee_name,
        interviewee_title=interviewee_title,
        interviewer_id=current_user.id,
        audio_filename=file.filename,
        transcript=transcript_text,
        diarization=diarization,
        gpt_summary=summary_result.get("summary"),
        follow_up_items=summary_result.get("follow_up_items", []),
        status=InterviewStatus.TRANSCRIBED if transcript_text else InterviewStatus.PENDING,
    )
    db.add(interview)
    await db.flush()
    return InterviewResponse.from_orm(interview)


@router.get("/{engagement_id}", response_model=List[InterviewResponse])
async def list_interviews(
    engagement_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> List[InterviewResponse]:
    result = await db.execute(
        select(Interview)
        .where(Interview.engagement_id == engagement_id)
        .order_by(Interview.created_at.desc())
    )
    return [InterviewResponse.from_orm(i) for i in result.scalars().all()]


@router.get("/detail/{interview_id}", response_model=InterviewResponse)
async def get_interview(
    interview_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> InterviewResponse:
    result = await db.execute(select(Interview).where(Interview.id == interview_id))
    interview = result.scalar_one_or_none()
    if not interview:
        raise HTTPException(status_code=404, detail="Interview not found")
    return InterviewResponse.from_orm(interview)


# ===== Phase B + C — management inquiry cross-validation + management-letter PDF =====

async def _gather_mgmt_audit(interview_id: uuid.UUID, db: AsyncSession):
    iv_q = await db.execute(select(Interview).where(Interview.id == interview_id))
    interview = iv_q.scalar_one_or_none()
    if not interview:
        raise HTTPException(status_code=404, detail="Interview not found")

    eng_q = await db.execute(
        select(Engagement).where(Engagement.id == interview.engagement_id)
    )
    eng = eng_q.scalar_one_or_none()

    ct_q = await db.execute(
        select(ControlTest).where(ControlTest.engagement_id == interview.engagement_id)
    )
    controls = ct_q.scalars().all()
    control_dicts = [
        {
            "id": str(c.id),
            "control_id": c.control_id,
            "effectiveness": c.effectiveness.value if hasattr(c.effectiveness, "value") else str(c.effectiveness),
            "deficiency_type": c.deficiency_type.value if hasattr(c.deficiency_type, "value") else str(c.deficiency_type),
        }
        for c in controls
    ]

    rp_q = await db.execute(
        select(RelatedParty).where(RelatedParty.engagement_id == interview.engagement_id)
    )
    rps = rp_q.scalars().all()
    rp_dicts = [
        {"id": str(r.id), "entity_name": r.entity_name, "relationship_type": r.relationship_type}
        for r in rps
    ]

    je_q = await db.execute(
        select(JournalEntry).where(JournalEntry.engagement_id == interview.engagement_id).limit(500)
    )
    jes = je_q.scalars().all()
    je_dicts = [
        {
            "id": str(j.id), "je_number": j.je_number,
            "debit_amount": float(j.debit_amount) if j.debit_amount is not None else None,
            "credit_amount": float(j.credit_amount) if j.credit_amount is not None else None,
            "account_code": j.account_code,
        }
        for j in jes
    ]

    interview_dict = {
        "id": str(interview.id),
        "interviewee_name": interview.interviewee_name,
        "interviewee_title": interview.interviewee_title,
        "status": interview.status.value if hasattr(interview.status, "value") else str(interview.status),
    }
    engagement_dict = (
        {"id": str(eng.id), "client_name": getattr(eng, "client_name", None)} if eng else {}
    )

    analyzer = ManagementInquiryAnalyzer()
    result = await analyzer.analyze(
        interview.transcript or "", engagement_dict, control_dicts, rp_dicts, je_dicts,
    )
    return interview, interview_dict, engagement_dict, control_dicts, rp_dicts, je_dicts, result


@router.post("/{interview_id}/mgmt-inquiry-audit")
async def mgmt_inquiry_audit(
    interview_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Phase B — cross-validate the management interview transcript against
    control tests + related parties + journal entries."""
    interview, iv_dict, eng_dict, controls, rps, jes, result = await _gather_mgmt_audit(interview_id, db)
    return {
        "status": "completed" if (interview.transcript or "").strip() else "no_transcript",
        "mode": result.get("mode"),
        "interview_id": str(interview_id),
        "transcript_excerpt": (interview.transcript or "")[:500],
        "controls_checked": len(controls),
        "related_parties_checked": len(rps),
        "journal_entries_checked": len(jes),
        "risk_signals": result.get("risk_signals", {}),
        "voice_entities": result.get("voice_entities", []),
        "missing_related_parties": result.get("missing_related_parties", []),
        "voice_amounts": result.get("voice_amounts", []),
        "je_contradictions": result.get("je_contradictions", []),
        "tone": result.get("tone", {}),
        "talking_points": result.get("talking_points", []),
    }


@router.get("/{interview_id}/mgmt-letter.pdf")
async def mgmt_letter_pdf(
    interview_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
):
    """Phase C — render the management-letter follow-up brief PDF."""
    interview, iv_dict, eng_dict, controls, rps, jes, result = await _gather_mgmt_audit(interview_id, db)
    pdf_bytes = render_management_letter_pdf(
        engagement=eng_dict,
        interview=iv_dict,
        transcript=interview.transcript or None,
        risk_signals=result.get("risk_signals", {}),
        voice_entities=result.get("voice_entities", []),
        missing_related_parties=result.get("missing_related_parties", []),
        voice_amounts=result.get("voice_amounts", []),
        je_contradictions=result.get("je_contradictions", []),
        tone=result.get("tone", {}),
        talking_points=result.get("talking_points", []),
        generated_by=getattr(current_user, "email", None) or str(current_user.id),
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_pdf_filename(str(interview_id))}"',
            "X-AuditLens-Tone": str(result.get("tone", {}).get("band", "unknown")),
            "X-AuditLens-RiskSignals": str(len(result.get("risk_signals", {}))),
            "X-AuditLens-MissingRP": str(len(result.get("missing_related_parties", []))),
            "X-AuditLens-Mode": result.get("mode", "unknown"),
        },
    )
