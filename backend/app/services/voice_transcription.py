from __future__ import annotations
"""
AuditLens AI — Voice Interview Transcription Service (UC-13)
=============================================================
Whisper Large v3 via DeepInfra + GPT-4.1 summary + follow-up tracker.
"""

from typing import Optional

import httpx

from app.config import get_settings

settings = get_settings()


async def transcribe_audio(
    audio_bytes: bytes,
    filename: str,
    language: str = "en",
) -> dict:
    """
    Transcribe audio using DeepInfra Whisper Large v3.
    Returns {"transcript": str, "diarization": list, "language": str}.
    """
    if not settings.DEEPINFRA_API_KEY:
        return {"transcript": "[Transcription unavailable — API key not configured]", "diarization": [], "language": language}

    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            response = await client.post(
                settings.DEEPINFRA_WHISPER_ENDPOINT,
                headers={"Authorization": f"Bearer {settings.DEEPINFRA_API_KEY}"},
                files={"file": (filename, audio_bytes, "audio/wav")},
                data={
                    "model": settings.DEEPINFRA_WHISPER_MODEL,
                    "language": language,
                    "response_format": "verbose_json",
                    "timestamp_granularities": "segment",
                },
            )
            response.raise_for_status()
            result = response.json()

            # Extract segments for diarization-like output
            segments = result.get("segments", [])
            diarization = [
                {
                    "speaker": f"Speaker {(i % 2) + 1}",  # alternate speakers (no true diarization in Whisper)
                    "start": seg.get("start", 0),
                    "end": seg.get("end", 0),
                    "text": seg.get("text", "").strip(),
                }
                for i, seg in enumerate(segments)
            ]

            return {
                "transcript": result.get("text", ""),
                "diarization": diarization,
                "language": result.get("language", language),
            }
    except Exception as exc:
        return {
            "transcript": f"[Transcription error: {exc}]",
            "diarization": [],
            "language": language,
        }


async def generate_interview_summary(
    transcript: str,
    interviewee_name: str,
    interviewee_title: str,
    engagement_context: str = "",
) -> dict:
    """
    GPT-4.1 summary of interview transcript with follow-up items.
    Returns {"summary": str, "follow_up_items": list[str]}.
    """
    if not settings.OPENAI_API_KEY or not transcript:
        return {"summary": "", "follow_up_items": []}

    prompt = (
        f"You are a senior audit manager reviewing an interview transcript.\n\n"
        f"Interviewee: {interviewee_name} ({interviewee_title})\n"
        f"Engagement context: {engagement_context}\n\n"
        f"TRANSCRIPT:\n{transcript[:4000]}\n\n"
        "Provide:\n"
        "1. A professional 3-4 sentence summary of the key points discussed\n"
        "2. A list of 3-5 follow-up audit procedures or open items that require attention\n\n"
        "Format your response as JSON: {\"summary\": \"...\", \"follow_up_items\": [\"item1\", \"item2\", ...]}"
    )

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY}"},
                json={
                    "model": settings.OPENAI_MODEL,
                    "messages": [{"role": "user", "content": prompt}],
                    "max_tokens": 800,
                    "temperature": 0.3,
                    "response_format": {"type": "json_object"},
                },
            )
            response.raise_for_status()
            import json
            content = response.json()["choices"][0]["message"]["content"]
            return json.loads(content)
    except Exception:
        return {"summary": "", "follow_up_items": []}


async def generate_reconciliation_narrative(
    account_code: str,
    account_name: str,
    variance: float,
    gl_balance: float,
    subledger_balance: Optional[float],
    materiality_threshold: float,
) -> Optional[str]:
    """GPT-4.1 narrative for reconciliation discrepancies (UC-04)."""
    if not settings.OPENAI_API_KEY:
        return None

    is_material = abs(variance) >= materiality_threshold
    prompt = (
        f"You are an audit manager reviewing a reconciliation discrepancy.\n\n"
        f"Account: {account_code} — {account_name}\n"
        f"GL Balance: ${gl_balance:,.2f}\n"
        f"Subledger Balance: ${subledger_balance:,.2f if subledger_balance else 'N/A'}\n"
        f"Variance: ${variance:,.2f}\n"
        f"Materiality Threshold: ${materiality_threshold:,.2f}\n"
        f"Is Material: {'YES' if is_material else 'NO'}\n\n"
        "Write a 2-3 sentence audit narrative explaining this discrepancy and recommending next steps. "
        "Be concise and professional."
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
