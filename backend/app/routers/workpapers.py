"""AuditLens AI — Workpaper router (UC-08)."""
from __future__ import annotations

import uuid
from typing import Annotated, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_auditor, require_senior_auditor
from app.models.user import User
from app.models.workpaper import Workpaper, WorkpaperStatus, WorkpaperType
from app.services.workpaper import compute_sha256, generate_workpaper_content

router = APIRouter(prefix="/workpapers", tags=["Workpapers"])


class WorkpaperCreate(BaseModel):
    engagement_id: uuid.UUID
    reference: str = Field(min_length=1, max_length=100)
    title: str = Field(min_length=1, max_length=500)
    workpaper_type: WorkpaperType = WorkpaperType.CUSTOM
    pcaob_standard: str = Field(default="AS 1215", max_length=100)
    content: str = Field(default="")
    context_data: Optional[dict] = None
    use_gpt: bool = True


class WorkpaperUpdate(BaseModel):
    content: Optional[str] = None
    status: Optional[WorkpaperStatus] = None
    reviewed_by_id: Optional[uuid.UUID] = None


class WorkpaperResponse(BaseModel):
    id: uuid.UUID
    engagement_id: uuid.UUID
    reference: str
    title: str
    workpaper_type: str
    pcaob_standard: str
    content: str
    gpt_narrative: Optional[str]
    status: str
    sha256_hash: Optional[str]
    signed_at: Optional[str]
    prepared_by_id: uuid.UUID
    created_at: str

    model_config = {"from_attributes": True}

    @classmethod
    def from_orm(cls, wp: Workpaper) -> "WorkpaperResponse":
        return cls(
            id=wp.id,
            engagement_id=wp.engagement_id,
            reference=wp.reference,
            title=wp.title,
            workpaper_type=wp.workpaper_type.value,
            pcaob_standard=wp.pcaob_standard,
            content=wp.content,
            gpt_narrative=wp.gpt_narrative,
            status=wp.status.value,
            sha256_hash=wp.sha256_hash,
            signed_at=wp.signed_at.isoformat() if wp.signed_at else None,
            prepared_by_id=wp.prepared_by_id,
            created_at=wp.created_at.isoformat() if wp.created_at else "",
        )


@router.post("", response_model=WorkpaperResponse, status_code=status.HTTP_201_CREATED)
async def create_workpaper(
    data: WorkpaperCreate,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> WorkpaperResponse:
    content = data.content
    gpt_narrative = None

    if data.use_gpt and data.context_data:
        gpt_narrative = await generate_workpaper_content(
            title=data.title,
            workpaper_type=data.workpaper_type.value,
            context_data=data.context_data,
            pcaob_standard=data.pcaob_standard,
        )
        if gpt_narrative and not content:
            content = gpt_narrative

    sha256 = compute_sha256(content) if content else None

    wp = Workpaper(
        engagement_id=data.engagement_id,
        reference=data.reference,
        title=data.title,
        workpaper_type=data.workpaper_type,
        pcaob_standard=data.pcaob_standard,
        content=content,
        gpt_narrative=gpt_narrative,
        status=WorkpaperStatus.DRAFT,
        sha256_hash=sha256,
        prepared_by_id=current_user.id,
    )
    db.add(wp)
    await db.flush()
    return WorkpaperResponse.from_orm(wp)


@router.patch("/{workpaper_id}", response_model=WorkpaperResponse)
async def update_workpaper(
    workpaper_id: uuid.UUID,
    data: WorkpaperUpdate,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> WorkpaperResponse:
    result = await db.execute(select(Workpaper).where(Workpaper.id == workpaper_id))
    wp = result.scalar_one_or_none()
    if not wp:
        raise HTTPException(status_code=404, detail="Workpaper not found")

    if data.content is not None:
        wp.content = data.content
        wp.sha256_hash = compute_sha256(data.content)

    if data.status is not None:
        wp.status = data.status

    if data.reviewed_by_id is not None:
        wp.reviewed_by_id = data.reviewed_by_id

    await db.flush()
    return WorkpaperResponse.from_orm(wp)


@router.get("/{engagement_id}/list", response_model=List[WorkpaperResponse])
async def list_workpapers(
    engagement_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> List[WorkpaperResponse]:
    result = await db.execute(
        select(Workpaper)
        .where(Workpaper.engagement_id == engagement_id)
        .order_by(Workpaper.reference)
    )
    return [WorkpaperResponse.from_orm(wp) for wp in result.scalars().all()]


@router.get("/{workpaper_id}", response_model=WorkpaperResponse)
async def get_workpaper(
    workpaper_id: uuid.UUID,
    current_user: Annotated[User, Depends(require_auditor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> WorkpaperResponse:
    result = await db.execute(select(Workpaper).where(Workpaper.id == workpaper_id))
    wp = result.scalar_one_or_none()
    if not wp:
        raise HTTPException(status_code=404, detail="Workpaper not found")
    return WorkpaperResponse.from_orm(wp)
