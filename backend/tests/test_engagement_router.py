from __future__ import annotations
"""
AuditLens AI — Engagement Router Integration Tests
===================================================
Tests for:
- POST /engagements — create engagement
- GET /engagements — list engagements
- GET /engagements/{id} — get by ID
- PATCH /engagements/{id} — update status/fields
- Access control (unauthenticated 401)
"""

import uuid
from datetime import date

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User


@pytest.mark.asyncio
class TestCreateEngagement:
    async def test_create_engagement_success(
        self,
        async_client: AsyncClient,
        auditor_token: str,
    ) -> None:
        """Auditor can create a new engagement."""
        response = await async_client.post(
            "/api/v1/engagements",
            json={
                "client_name": "Acme Corporation",
                "client_industry": "Manufacturing",
                "fiscal_year_end": "2024-12-31",
                "materiality_threshold": 100000.0,
                "performance_materiality": 75000.0,
            },
            headers={"Authorization": f"Bearer {auditor_token}"},
        )
        assert response.status_code == 201
        data = response.json()
        assert data["client_name"] == "Acme Corporation"
        assert data["client_industry"] == "Manufacturing"
        assert data["status"] == "planning"
        assert "id" in data

    async def test_create_engagement_unauthenticated_401(
        self,
        async_client: AsyncClient,
    ) -> None:
        response = await async_client.post(
            "/api/v1/engagements",
            json={"client_name": "Test", "fiscal_year_end": "2024-12-31",
                  "materiality_threshold": 0, "performance_materiality": 0},
        )
        assert response.status_code == 401

    async def test_create_engagement_missing_required_field_422(
        self,
        async_client: AsyncClient,
        auditor_token: str,
    ) -> None:
        """Missing fiscal_year_end should return 422."""
        response = await async_client.post(
            "/api/v1/engagements",
            json={"client_name": "No Date Corp", "materiality_threshold": 0, "performance_materiality": 0},
            headers={"Authorization": f"Bearer {auditor_token}"},
        )
        assert response.status_code == 422


@pytest.mark.asyncio
class TestListEngagements:
    async def test_list_engagements_returns_200(
        self,
        async_client: AsyncClient,
        auditor_token: str,
        engagement,
    ) -> None:
        response = await async_client.get(
            "/api/v1/engagements",
            headers={"Authorization": f"Bearer {auditor_token}"},
        )
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        assert len(data) >= 1

    async def test_list_engagements_unauthenticated_401(
        self,
        async_client: AsyncClient,
    ) -> None:
        response = await async_client.get("/api/v1/engagements")
        assert response.status_code == 401

    async def test_list_engagements_pagination(
        self,
        async_client: AsyncClient,
        auditor_token: str,
    ) -> None:
        response = await async_client.get(
            "/api/v1/engagements?limit=1&skip=0",
            headers={"Authorization": f"Bearer {auditor_token}"},
        )
        assert response.status_code == 200
        data = response.json()
        assert len(data) <= 1


@pytest.mark.asyncio
class TestGetEngagement:
    async def test_get_engagement_by_id(
        self,
        async_client: AsyncClient,
        auditor_token: str,
        engagement,
    ) -> None:
        response = await async_client.get(
            f"/api/v1/engagements/{engagement.id}",
            headers={"Authorization": f"Bearer {auditor_token}"},
        )
        assert response.status_code == 200
        data = response.json()
        assert data["id"] == str(engagement.id)
        assert data["client_name"] == "Test Corp"

    async def test_get_engagement_not_found_404(
        self,
        async_client: AsyncClient,
        auditor_token: str,
    ) -> None:
        response = await async_client.get(
            f"/api/v1/engagements/{uuid.uuid4()}",
            headers={"Authorization": f"Bearer {auditor_token}"},
        )
        assert response.status_code == 404


@pytest.mark.asyncio
class TestUpdateEngagement:
    async def test_update_engagement_status(
        self,
        async_client: AsyncClient,
        auditor_token: str,
        engagement,
    ) -> None:
        response = await async_client.patch(
            f"/api/v1/engagements/{engagement.id}",
            json={"status": "review"},
            headers={"Authorization": f"Bearer {auditor_token}"},
        )
        assert response.status_code == 200
        assert response.json()["status"] == "review"

    async def test_update_engagement_not_found_404(
        self,
        async_client: AsyncClient,
        auditor_token: str,
    ) -> None:
        response = await async_client.patch(
            f"/api/v1/engagements/{uuid.uuid4()}",
            json={"status": "completed"},
            headers={"Authorization": f"Bearer {auditor_token}"},
        )
        assert response.status_code == 404
