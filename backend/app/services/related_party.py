from __future__ import annotations
"""
AuditLens AI — Related Party Detection Service (UC-06)
========================================================
Levenshtein distance + GPT-4.1 entity resolution + ASC 850 checklist.
"""

import json
from typing import Optional

import httpx
from Levenshtein import distance as levenshtein_distance

from app.config import get_settings

settings = get_settings()

SIMILARITY_THRESHOLD = 0.75  # proportion match required to flag as potential related party


def normalized_similarity(a: str, b: str) -> float:
    """Return 0-1 similarity score (1 = identical)."""
    a, b = a.lower().strip(), b.lower().strip()
    if not a or not b:
        return 0.0
    max_len = max(len(a), len(b))
    if max_len == 0:
        return 1.0
    return 1.0 - levenshtein_distance(a, b) / max_len


def find_related_party_candidates(
    known_parties: list[str],  # vendor names, entity names from GL
    reference_entities: list[str],  # disclosed related party names
) -> list[dict]:
    """
    Fuzzy match GL vendor/entity names against disclosed related parties.
    Returns candidates above the similarity threshold.
    """
    candidates = []
    for party in known_parties:
        for ref in reference_entities:
            score = normalized_similarity(party, ref)
            if score >= SIMILARITY_THRESHOLD:
                candidates.append({
                    "gl_entity": party,
                    "reference_entity": ref,
                    "similarity_score": round(score, 4),
                    "exact_match": score == 1.0,
                })

    # Deduplicate and sort by score descending
    seen = set()
    unique = []
    for c in sorted(candidates, key=lambda x: x["similarity_score"], reverse=True):
        key = (c["gl_entity"], c["reference_entity"])
        if key not in seen:
            seen.add(key)
            unique.append(c)

    return unique


async def confirm_related_party_with_gpt(
    gl_entity: str,
    reference_entity: str,
    transaction_context: str = "",
) -> dict:
    """
    Use GPT-4.1 to confirm whether the fuzzy-matched entities are truly the same
    related party and assess ASC 850 disclosure requirements.
    """
    if not settings.OPENAI_API_KEY:
        return {
            "is_related_party": True,
            "confidence": "medium",
            "asc_850_disclosure_required": True,
            "gpt_explanation": "Manual review required (AI not configured)",
        }

    prompt = (
        f"You are an expert auditor reviewing potential related party transactions under ASC 850.\n\n"
        f"GL Entity Name: '{gl_entity}'\n"
        f"Disclosed Related Party: '{reference_entity}'\n"
        f"Transaction Context: {transaction_context or 'Not provided'}\n\n"
        "Assess whether these refer to the same entity or a related party relationship.\n"
        "Return JSON with keys:\n"
        "- is_related_party (boolean)\n"
        "- confidence (high/medium/low)\n"
        "- asc_850_disclosure_required (boolean)\n"
        "- gpt_explanation (1-2 sentences)\n"
        "- relationship_type (e.g. Subsidiary, Director, Shareholder, etc.)"
    )

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY}"},
                json={
                    "model": settings.OPENAI_MODEL,
                    "messages": [{"role": "user", "content": prompt}],
                    "max_tokens": 400,
                    "temperature": 0.1,
                    "response_format": {"type": "json_object"},
                },
            )
            response.raise_for_status()
            return json.loads(response.json()["choices"][0]["message"]["content"])
    except Exception:
        return {
            "is_related_party": True,
            "confidence": "low",
            "asc_850_disclosure_required": True,
            "gpt_explanation": "Error during AI analysis — manual review required.",
        }


def build_network_graph_data(related_parties: list[dict]) -> dict:
    """
    Build D3.js force-directed graph data structure for related party network.
    Returns {"nodes": [...], "links": [...]}.
    """
    nodes: list[dict] = []
    links: list[dict] = []
    node_ids: set[str] = set()

    def add_node(entity_id: str, label: str, node_type: str) -> None:
        if entity_id not in node_ids:
            node_ids.add(entity_id)
            nodes.append({"id": entity_id, "label": label, "type": node_type})

    for rp in related_parties:
        source_id = f"client_{rp.get('engagement_id', 'unknown')}"
        target_id = f"rp_{rp.get('id', rp.get('entity_name', 'unknown'))}"

        add_node(source_id, "Audit Client", "client")
        add_node(target_id, rp.get("entity_name", "Unknown"), "related_party")

        links.append({
            "source": source_id,
            "target": target_id,
            "relationship": rp.get("relationship_type", "Related Party"),
            "amount": rp.get("transaction_amount", 0),
            "disclosure_required": rp.get("disclosure_required", True),
        })

    return {"nodes": nodes, "links": links}
