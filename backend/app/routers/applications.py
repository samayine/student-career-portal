from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from app.database import get_db
from app.dependencies import get_current_user
from app.models.job import ApplicationStatus, Job, JobApplication
from app.models.user import User, UserRole
from app.schemas.job import (
    ApplicationCreate,
    ApplicationRead,
    ApplicationReadWithJob,
    ApplicationReadWithStudent,
    ApplicationStatusUpdate,
    ApplicationWithdrawal,
    CandidatePage,
)
from app.services.applications import change_status, submit_application, withdraw_application
from app.services.hiring import CandidateSort, candidate_page
from app.utils.exceptions import ForbiddenException, NotFoundException

router = APIRouter(tags=["Applications"])


@router.post(
    "/jobs/{job_id}/apply",
    response_model=ApplicationRead,
    status_code=status.HTTP_201_CREATED,
)
async def apply_to_job(
    job_id: UUID,
    application_in: ApplicationCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await submit_application(db, current_user, job_id, application_in)


async def require_job_access(
    job_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    owner_id = await db.scalar(select(Job.posted_by).where(Job.id == job_id))
    if owner_id is None:
        raise NotFoundException("Job")
    if owner_id != current_user.id and current_user.role != UserRole.ADMIN:
        raise ForbiddenException("Access denied")


@router.get("/jobs/{job_id}/pipeline", dependencies=[Depends(require_job_access)])
async def get_pipeline(
    job_id: UUID,
    q: str = Query("", max_length=200),
    stage: ApplicationStatus | None = None,
    sort: CandidateSort = "newest",
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> CandidatePage:
    return await candidate_page(db, job_id, q, stage, sort, skip, limit)


@router.get(
    "/jobs/{job_id}/applications",
    response_model=List[ApplicationReadWithStudent],
    dependencies=[Depends(require_job_access)],
)
async def list_job_applications(job_id: UUID, db: AsyncSession = Depends(get_db)):
    """Full application list for existing API clients."""
    result = await db.execute(
        select(JobApplication)
        .options(selectinload(JobApplication.student))
        .where(JobApplication.job_id == job_id, JobApplication.visible_to_employers)
        .order_by(JobApplication.applied_at.desc())
    )
    return result.scalars().all()


@router.patch("/applications/{application_id}/status", response_model=ApplicationRead)
async def update_application_status(
    application_id: UUID,
    status_update: ApplicationStatusUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await change_status(db, current_user, application_id, status_update)


@router.post("/applications/{application_id}/withdraw", response_model=ApplicationRead)
async def withdraw(
    application_id: UUID,
    withdrawal: ApplicationWithdrawal,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await withdraw_application(db, current_user, application_id, withdrawal.expected_status)


@router.get("/me/applications", response_model=List[ApplicationReadWithJob])
async def get_my_applications(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Get the current student's job applications (with job details).
    """
    if current_user.role != UserRole.STUDENT:
        raise ForbiddenException(detail="Only students have applications")

    result = await db.execute(
        select(JobApplication)
        .options(
            selectinload(JobApplication.job).selectinload(Job.company),
            joinedload(JobApplication.changes),
        )
        .where(JobApplication.student_id == current_user.id)
        .order_by(JobApplication.updated_at.desc(), JobApplication.id)
    )
    return result.unique().scalars().all()
