"""
AuditLens AI — Pytest configuration and fixtures.
Uses in-memory SQLite via aiosqlite for fast, isolated tests.
"""
import os
os.environ.setdefault("SECRET_KEY", "test-secret-key-for-ci-minimum-32-chars-ok!")
os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///:memory:")
os.environ.setdefault("REDIS_URL", "redis://localhost:6379/0")


import uuid
from datetime import date
from typing import AsyncGenerator

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.database import Base, get_db
from app.main import app
from app.models.engagement import Engagement, EngagementStatus
from app.models.user import User, UserRole
from app.routers.auth import _create_token, _hash_password

TEST_DB_URL = "sqlite+aiosqlite:///:memory:"

test_engine = create_async_engine(TEST_DB_URL, echo=False)
TestSessionLocal = async_sessionmaker(bind=test_engine, class_=AsyncSession, expire_on_commit=False)


@pytest_asyncio.fixture(scope="session", autouse=True)
async def create_tables():
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest_asyncio.fixture
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    async with TestSessionLocal() as session:
        yield session
        await session.rollback()


@pytest_asyncio.fixture
async def async_client(db_session: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        yield client
    app.dependency_overrides.clear()


# ── Seed users ────────────────────────────────────────────────────────────────

@pytest_asyncio.fixture
async def auditor_user(db_session: AsyncSession) -> User:
    user = User(
        email=f"auditor_{uuid.uuid4().hex[:6]}@test.com",
        hashed_password=_hash_password("testpass123"),
        full_name="Test Auditor",
        firm_name="Test Firm",
        role=UserRole.AUDITOR,
    )
    db_session.add(user)
    await db_session.flush()
    return user


@pytest_asyncio.fixture
async def senior_user(db_session: AsyncSession) -> User:
    user = User(
        email=f"senior_{uuid.uuid4().hex[:6]}@test.com",
        hashed_password=_hash_password("testpass123"),
        full_name="Senior Auditor",
        firm_name="Test Firm",
        role=UserRole.SENIOR_AUDITOR,
    )
    db_session.add(user)
    await db_session.flush()
    return user


@pytest_asyncio.fixture
async def admin_user(db_session: AsyncSession) -> User:
    user = User(
        email=f"admin_{uuid.uuid4().hex[:6]}@test.com",
        hashed_password=_hash_password("testpass123"),
        full_name="Admin User",
        firm_name="Test Firm",
        role=UserRole.ADMIN,
    )
    db_session.add(user)
    await db_session.flush()
    return user


@pytest_asyncio.fixture
def auditor_token(auditor_user: User) -> str:
    return _create_token(str(auditor_user.id), auditor_user.role.value)


@pytest_asyncio.fixture
def senior_token(senior_user: User) -> str:
    return _create_token(str(senior_user.id), senior_user.role.value)


@pytest_asyncio.fixture
def admin_token(admin_user: User) -> str:
    return _create_token(str(admin_user.id), admin_user.role.value)


# ── Seed engagement ───────────────────────────────────────────────────────────

@pytest_asyncio.fixture
async def engagement(auditor_user: User, db_session: AsyncSession) -> Engagement:
    eng = Engagement(
        lead_auditor_id=auditor_user.id,
        client_name="Test Corp",
        client_industry="Technology",
        fiscal_year_end=date(2024, 12, 31),
        engagement_type="Financial Audit",
        status=EngagementStatus.FIELDWORK,
        materiality_threshold=50000.0,
        performance_materiality=37500.0,
        pcaob_compliant=True,
    )
    db_session.add(eng)
    await db_session.flush()
    return eng
