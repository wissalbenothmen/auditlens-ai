from __future__ import annotations
"""
AuditLens AI — Immutable Audit Trail Service (UC-12)
=====================================================
SHA-256 hash chain, digital signature, SEC/PCAOB export.

The hash chain is the load-bearing compliance feature of the product. It must
verify under two different DB backends (SQLite for dev, Postgres for prod), so
the canonical hashed payload uses an explicit ISO-8601 UTC timestamp with
microsecond precision, normalised through `_canonical_ts` on both write and
verify paths.
"""

import hashlib
import json
import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit_trail import AuditTrailEvent


def _canonical_ts(dt: Optional[datetime]) -> str:
    """Render a datetime in a single canonical UTC form, regardless of DB tz handling.

    SQLite stores datetimes as naive strings; Postgres preserves tzinfo. We force
    everything to UTC and emit a deterministic format so the hash chain verifies
    identically across both backends.
    """
    if dt is None:
        return ""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def _build_event_payload(
    *,
    action: str,
    resource_type: str,
    resource_id: Optional[str],
    user_id: Optional[uuid.UUID],
    engagement_id: Optional[uuid.UUID],
    detail: Optional[dict],
    ts: datetime,
) -> dict:
    """Single source of truth for the hashed payload — used on both write and verify."""
    return {
        "action": action,
        "resource_type": resource_type,
        "resource_id": resource_id,
        "user_id": str(user_id) if user_id else None,
        "engagement_id": str(engagement_id) if engagement_id else None,
        "detail": detail,
        "timestamp": _canonical_ts(ts),
    }


def _compute_event_hash(event_data: dict, previous_hash: Optional[str]) -> str:
    """SHA-256 hash of canonical JSON event data + previous hash (blockchain-like chain)."""
    payload = json.dumps(event_data, sort_keys=True, default=str)
    raw = f"{previous_hash or ''}:{payload}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


async def log_event(
    db: AsyncSession,
    action: str,
    resource_type: str,
    resource_id: Optional[str] = None,
    user_id: Optional[uuid.UUID] = None,
    engagement_id: Optional[uuid.UUID] = None,
    detail: Optional[dict] = None,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
) -> AuditTrailEvent:
    """Write an immutable audit trail event with hash chain.

    The timestamp used in the hash is also set explicitly on `created_at` so the
    verify path can reproduce the exact bytes without depending on DB-default
    behaviour.
    """
    # Get the last event hash for the chain (engagement-scoped if engagement is provided
    # so per-engagement export verifies cleanly; falls back to global ordering otherwise).
    if engagement_id is not None:
        result = await db.execute(
            select(AuditTrailEvent)
            .where(AuditTrailEvent.engagement_id == engagement_id)
            .order_by(AuditTrailEvent.created_at.desc())
            .limit(1)
        )
    else:
        result = await db.execute(
            select(AuditTrailEvent)
            .order_by(AuditTrailEvent.created_at.desc())
            .limit(1)
        )
    last_event = result.scalar_one_or_none()
    previous_hash = last_event.sha256_hash if last_event else None

    now = datetime.now(timezone.utc)

    event_data = _build_event_payload(
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        user_id=user_id,
        engagement_id=engagement_id,
        detail=detail,
        ts=now,
    )
    sha256 = _compute_event_hash(event_data, previous_hash)

    event = AuditTrailEvent(
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        user_id=user_id,
        engagement_id=engagement_id,
        detail=detail,
        ip_address=ip_address,
        user_agent=user_agent,
        sha256_hash=sha256,
        previous_hash=previous_hash,
        created_at=now,
    )
    db.add(event)
    await db.flush()
    return event


def verify_hash_chain(events: list[AuditTrailEvent]) -> dict:
    """Verify integrity of the audit trail hash chain.

    Returns {valid, broken_at, total_events, broken_event_id?}.
    Uses the same `_build_event_payload` + `_canonical_ts` helpers as `log_event`
    so the reconstructed bytes match exactly.
    """
    if not events:
        return {"valid": True, "broken_at": None, "total_events": 0}

    sorted_events = sorted(events, key=lambda e: e.created_at)
    previous_hash: Optional[str] = None

    for idx, event in enumerate(sorted_events):
        event_data = _build_event_payload(
            action=event.action,
            resource_type=event.resource_type,
            resource_id=event.resource_id,
            user_id=event.user_id,
            engagement_id=event.engagement_id,
            detail=event.detail,
            ts=event.created_at,
        )
        expected_hash = _compute_event_hash(event_data, previous_hash)

        if event.sha256_hash != expected_hash:
            return {
                "valid": False,
                "broken_at": idx,
                "broken_event_id": str(event.id),
                "total_events": len(sorted_events),
            }

        # The chain advances on the *stored* hash, which is what new events
        # were linked to at write time.
        previous_hash = event.sha256_hash

    return {"valid": True, "broken_at": None, "total_events": len(sorted_events)}


def export_audit_trail_text(events: list[AuditTrailEvent], engagement_name: str) -> str:
    """Generate human-readable audit trail export for SEC/PCAOB."""
    lines = [
        f"AUDIT TRAIL EXPORT — {engagement_name}",
        f"Generated: {datetime.now(timezone.utc).isoformat()} UTC",
        f"Total Events: {len(events)}",
        "=" * 80,
        "",
    ]

    for event in sorted(events, key=lambda e: e.created_at):
        lines.extend([
            f"Timestamp: {_canonical_ts(event.created_at)}",
            f"Action: {event.action}",
            f"Resource: {event.resource_type} / {event.resource_id or 'N/A'}",
            f"User: {event.user_id or 'System'}",
            f"SHA-256: {event.sha256_hash or 'N/A'}",
            f"Prev Hash: {event.previous_hash or 'GENESIS'}",
            "-" * 40,
        ])

    return "\n".join(lines)
