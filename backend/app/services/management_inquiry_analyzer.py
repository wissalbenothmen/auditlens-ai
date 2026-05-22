"""Phase B — voice management-inquiry interview ↔ control tests + JEs + related parties.

Per the PDF spec for project_05 (AuditLens AI):
    "Cross-references the auditor's voice management inquiry against the
     engagement's open control deficiencies, anomalous journal entries, and
     declared related parties. Flags admissions of override, omitted related
     parties, JE contradictions, and tone-at-the-top concerns. Produces a
     management-letter follow-up brief."

This service:
- Reads the latest Interview.transcript for the engagement
- Detects audit-risk signals:
    * `override_admission`: management says "I approved that even though…" / "we skipped…"
    * `pressure_incentive`: "we have to hit Q4 numbers / earnings pressure"
    * `unusual_transaction`: "side deal / off-balance-sheet / round-trip"
    * `control_bypass`: "the system lets us / I sign for him / no segregation"
    * `related_party_mention`: extracts ProperCase entity names mentioned in
      voice that are NOT on the engagement's RelatedParty list
    * `je_contradiction`: interviewee cites $/account that doesn't match any
      JE on file
- Returns: risk_signals, missing_related_parties, je_contradictions,
  tone_at_the_top_score, talking_points
"""
from __future__ import annotations

import os
import re
from typing import Any, Dict, List, Optional, Set


_RISK_PATTERNS: Dict[str, List[str]] = {
    "override_admission": [
        r"\bi\s+approved\b[^.]{0,40}\b(even\s+though|despite|without|before)\b",
        r"\b(we\s+(skipped|bypassed|overrode|overrid))\b",
        r"\b(i\s+(told|asked)\s+(them|him|her)\s+to\s+(record|post|book))\b",
        r"\b(off[-\s]?the[-\s]?books|under\s+the\s+table)\b",
    ],
    "pressure_incentive": [
        r"\b(hit\s+(q\d|quarter|earnings|forecast)\s+numbers?)\b",
        r"\b(bonus\s+(target|threshold|incentive))\b",
        r"\b(under\s+pressure\s+to\s+(book|recognize|defer))\b",
        r"\b(make\s+(the\s+)?numbers?\s+work)\b",
        r"\b(management\s+(needs|wants)\s+to\s+show)\b",
    ],
    "unusual_transaction": [
        r"\b(side\s+deal|side[-\s]?letter|round[-\s]?trip(ping)?)\b",
        r"\b(off[-\s]?balance[-\s]?sheet)\b",
        r"\b(special\s+purpose\s+(entity|vehicle)|spv|spe)\b",
        r"\b(channel\s+stuffing|bill\s+and\s+hold)\b",
        r"\b(consulting\s+fee\s+to\s+a\s+(related|connected))\b",
    ],
    "control_bypass": [
        r"\b(the\s+system\s+lets\s+(us|me|anyone))\b",
        r"\b(no\s+segregation\s+of\s+duties|sod\s+gap)\b",
        r"\b(i\s+sign(\s+off)?\s+for\s+(him|her|them))\b",
        r"\b(password[-\s]?sharing|using\s+(his|her|their)\s+login)\b",
        r"\b(approval\s+(workflow|matrix)\s+(broken|bypassed))\b",
    ],
    "tone_at_the_top_concern": [
        r"\b(culture\s+is\s+(aggressive|toxic|fear))\b",
        r"\b(ceo\s+(yells|threaten\w+))\b",
        r"\b(retaliation\s+(against|for))\b",
        r"\b(whistleblower\s+(retaliat|hotline\s+(broken|ignored)))\b",
    ],
    "going_concern_hint": [
        r"\b(cash\s+runway\s+(of\s+)?(only|less\s+than)\s+\d+\s+months?)\b",
        r"\b(covenant\s+(breach|violation|trigger))\b",
        r"\b(can'?t\s+(meet|make)\s+payroll)\b",
    ],
}

# Proper-noun entity extractor (two-word capitalised name).
_ENTITY_RE = re.compile(r"\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3})\b")
_STOP_ENTITY_PHRASES: Set[str] = {
    "Last Year", "This Quarter", "Next Quarter", "First Quarter", "Second Quarter",
    "Third Quarter", "Fourth Quarter", "The Company", "Our Company", "Senior Management",
    "Internal Audit", "External Auditor", "Audit Committee", "Board Of Directors",
    "Chief Executive", "Chief Financial", "United States", "New York", "Audit Quality",
}

# Money mentions (we'll cross-check vs JE rows)
_MONEY_RE = re.compile(
    r"\$\s*(\d{1,3}(?:[,\s]\d{3})*(?:\.\d+)?)\s*(?:(k|m|b|million|billion|thousand))?\b",
    re.IGNORECASE,
)


def _find(text: str, patterns: List[str]) -> List[str]:
    if not text:
        return []
    out: list[str] = []
    for pat in patterns:
        for m in re.finditer(pat, text, flags=re.IGNORECASE):
            start = max(0, m.start() - 20)
            end = min(len(text), m.end() + 50)
            span = text[start:end].strip()
            if span and span not in out:
                out.append(span)
    return out[:3]


def detect_risk_signals(transcript: str) -> Dict[str, List[str]]:
    return {k: ev for k, p in _RISK_PATTERNS.items() if (ev := _find(transcript, p))}


def extract_voice_entities(transcript: str) -> List[str]:
    """Pull ProperCase entity-like phrases out of the transcript."""
    if not transcript:
        return []
    out: list[str] = []
    for m in _ENTITY_RE.finditer(transcript):
        name = m.group(1).strip()
        if name in _STOP_ENTITY_PHRASES:
            continue
        if name not in out:
            out.append(name)
    return out


def detect_missing_related_parties(
    voice_entities: List[str],
    declared_parties: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Voice entities not present (loose substring match) on the engagement's RelatedParty list."""
    if not voice_entities or declared_parties is None:
        return []
    declared_low = [str(p.get("entity_name") or "").lower() for p in declared_parties]
    out: list[dict] = []
    for ent in voice_entities:
        low = ent.lower()
        # Skip pure person-name pairs that are unlikely entities (very short)
        if len(low) < 5:
            continue
        if any(low in d or d in low for d in declared_low if d):
            continue
        out.append({
            "voice_entity": ent,
            "note": (
                f"Voice references {ent!r} but no RelatedParty row covers it. "
                "Confirm whether the entity is a related party requiring ASC 850 disclosure."
            ),
        })
    return out[:8]


def _money_to_float(amount: str, suffix: Optional[str]) -> Optional[float]:
    try:
        v = float(amount.replace(",", "").replace(" ", ""))
    except ValueError:
        return None
    if suffix:
        s = suffix.lower()
        if s in ("k", "thousand"):
            v *= 1_000
        elif s in ("m", "million"):
            v *= 1_000_000
        elif s in ("b", "billion"):
            v *= 1_000_000_000
    return v


def extract_voice_amounts(transcript: str) -> List[float]:
    out: list[float] = []
    if not transcript:
        return out
    for m in _MONEY_RE.finditer(transcript):
        v = _money_to_float(m.group(1), m.group(2))
        if v is not None:
            out.append(v)
    return out


def detect_je_contradictions(
    voice_amounts: List[float],
    journal_entries: List[Dict[str, Any]],
    tolerance: float = 0.001,
) -> List[Dict[str, Any]]:
    """Voice amount that doesn't match (within tolerance) any JE debit OR credit."""
    if not voice_amounts or not journal_entries:
        return []
    je_amounts: list[float] = []
    for je in journal_entries:
        for k in ("debit_amount", "credit_amount"):
            v = je.get(k)
            if v is not None:
                try:
                    je_amounts.append(float(v))
                except (TypeError, ValueError):
                    continue
    if not je_amounts:
        return []
    out: list[dict] = []
    for v in voice_amounts:
        # Skip rounding-noise dollar amounts (< $1000) — too noisy for materiality.
        if v < 1000:
            continue
        if not any(abs(v - je) / max(v, je) <= tolerance for je in je_amounts if je > 0):
            out.append({
                "voice_amount": v,
                "note": (
                    f"Voice cites ${v:,.2f} but no JE on file matches within {tolerance*100:.1f}%. "
                    "Confirm whether the amount is unrecorded or off-system."
                ),
            })
    return out[:6]


def compute_tone_score(
    signals: Dict[str, List[str]], ineffective_controls: int,
) -> Dict[str, Any]:
    """Composite 0-100 tone-at-the-top score (lower = worse).

    Penalties:
    - override_admission: -30
    - pressure_incentive: -15
    - unusual_transaction: -20
    - control_bypass: -15
    - tone_at_the_top_concern: -25
    - going_concern_hint: -10
    - per ineffective control: -5
    """
    base = 100
    penalty_map = {
        "override_admission": 30,
        "pressure_incentive": 15,
        "unusual_transaction": 20,
        "control_bypass": 15,
        "tone_at_the_top_concern": 25,
        "going_concern_hint": 10,
    }
    drivers: list[str] = []
    for k in signals:
        if k in penalty_map:
            base -= penalty_map[k]
            drivers.append(f"{k}:-{penalty_map[k]}")
    if ineffective_controls:
        delta = min(25, ineffective_controls * 5)
        base -= delta
        drivers.append(f"ineffective_controls({ineffective_controls}):-{delta}")
    base = max(0, base)
    if base >= 80:
        band = "low"
    elif base >= 60:
        band = "medium"
    elif base >= 40:
        band = "high"
    else:
        band = "critical"
    return {"score": base, "band": band, "drivers": drivers}


class ManagementInquiryAnalyzer:
    """Cross-validate a management-interview transcript against the engagement state."""

    def __init__(self) -> None:
        self.mock_mode = (
            os.environ.get("MOCK_FRAUD_GPT", "").lower() in {"1", "true", "yes"}
            or not os.environ.get("OPENAI_API_KEY")
        )

    async def analyze(
        self,
        transcript: str,
        engagement: Dict[str, Any],
        control_tests: List[Dict[str, Any]],
        related_parties: List[Dict[str, Any]],
        journal_entries: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        if not (transcript or "").strip():
            return {
                "mode": "no_transcript",
                "risk_signals": {},
                "voice_entities": [],
                "missing_related_parties": [],
                "voice_amounts": [],
                "je_contradictions": [],
                "tone": {"score": None, "band": "unknown", "drivers": []},
                "talking_points": [],
            }

        signals = detect_risk_signals(transcript)
        entities = extract_voice_entities(transcript)
        missing_rp = detect_missing_related_parties(entities, related_parties or [])
        amounts = extract_voice_amounts(transcript)
        je_contra = detect_je_contradictions(amounts, journal_entries or [])

        ineffective = sum(
            1 for c in (control_tests or [])
            if (c.get("effectiveness") or "").lower() == "ineffective"
            or (c.get("deficiency_type") or "").lower() in {"significant_deficiency", "material_weakness"}
        )
        tone = compute_tone_score(signals, ineffective)

        talking_points: list[dict] = []
        if "override_admission" in signals:
            talking_points.append({
                "topic": "override_admission",
                "severity": "critical",
                "point": (
                    "Voice contains management OVERRIDE admission — escalate to engagement "
                    "partner immediately + expand testing per PCAOB AS 2401."
                ),
            })
        if "tone_at_the_top_concern" in signals or tone["band"] == "critical":
            talking_points.append({
                "topic": "tone_at_the_top",
                "severity": "critical",
                "point": (
                    f"Tone-at-the-top score {tone['score']}/100 ({tone['band']} band). "
                    "Document in management-letter and reassess fraud risk."
                ),
            })
        if "pressure_incentive" in signals:
            talking_points.append({
                "topic": "pressure_incentive",
                "severity": "high",
                "point": (
                    "Voice surfaces earnings-pressure or bonus incentive — apply professional "
                    "skepticism per SAS 145 + expand cut-off testing."
                ),
            })
        if "unusual_transaction" in signals:
            talking_points.append({
                "topic": "unusual_transaction",
                "severity": "high",
                "point": (
                    "Voice mentions side-deal / off-balance-sheet / round-trip — request "
                    "supporting docs + run JE anomaly query on the related accounts."
                ),
            })
        if "control_bypass" in signals:
            talking_points.append({
                "topic": "control_bypass",
                "severity": "high",
                "point": (
                    "Voice describes a control bypass — re-test the relevant control with "
                    "expanded sample + reassess control reliance."
                ),
            })
        if missing_rp:
            talking_points.append({
                "topic": "related_party_omissions",
                "severity": "medium",
                "point": (
                    f"{len(missing_rp)} entity name(s) referenced in voice are NOT on the "
                    "RelatedParty list — confirm ASC 850 disclosure status."
                ),
            })
        if je_contra:
            talking_points.append({
                "topic": "je_contradictions",
                "severity": "medium",
                "point": (
                    f"{len(je_contra)} dollar amount(s) in voice don't match any JE on file — "
                    "investigate unrecorded liabilities / off-system entries."
                ),
            })
        if not signals and not missing_rp and not je_contra:
            talking_points.append({
                "topic": "summary",
                "severity": "info",
                "point": "Management inquiry consistent with engagement record — no audit-risk escalation needed.",
            })

        return {
            "mode": "deterministic",
            "risk_signals": signals,
            "voice_entities": entities,
            "missing_related_parties": missing_rp,
            "voice_amounts": amounts,
            "je_contradictions": je_contra,
            "tone": tone,
            "talking_points": talking_points,
        }
