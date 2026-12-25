from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.job import ApplicationChange, ApplicationStatus, Job, JobApplication, JobStatus
from app.models.user import User, UserRole
from app.schemas.job import ApplicationCreate, ApplicationStatusUpdate
from app.services.resumes import validate_resume
from app.utils.exceptions import (
    BadRequestException,
    ConflictException,
    ForbiddenException,
    NotFoundException,
)


async def submit_application(
    db: AsyncSession, candidate: User, job_id: UUID, data: ApplicationCreate
) -> JobApplication:
    if candidate.role != UserRole.CANDIDATE:
        raise ForbiddenException("Only candidates can apply to jobs")

    # Concurrent applicants may read together. Closing the posting must wait.
    job = await db.scalar(select(Job).where(Job.id == job_id).with_for_update(read=True))
    if not job or job.status == JobStatus.DRAFT:
        raise NotFoundException("Job")
    if job.status != JobStatus.ACTIVE or (job.deadline and job.deadline <= datetime.now(UTC)):
        raise BadRequestException("This job is no longer accepting applications")
    await validate_resume(db, candidate.id, data.resume_url)

    statement = (
        insert(JobApplication)
        .values(**data.model_dump(), job_id=job_id, candidate_id=candidate.id)
        .on_conflict_do_nothing(constraint="uq_application_job_candidate")
        .returning(JobApplication)
    )
    application = await db.scalar(statement)
    if application is None:
        raise ConflictException("You have already applied to this job")
    await db.commit()
    return application


async def _transition(
    db: AsyncSession, application: JobApplication, target: ApplicationStatus,
    expected: ApplicationStatus | None,
) -> JobApplication:
    # Both callers hold the row lock until the status and its history commit together.
    if expected is not None and application.status != expected:
        raise ConflictException("This application changed since you opened it. Refresh before updating.")
    if application.status == ApplicationStatus.WITHDRAWN:
        raise ConflictException("This application was withdrawn.")
    if target != application.status:
        now = datetime.now(UTC)
        application.status = target
        application.updated_at = now
        db.add(ApplicationChange(application_id=application.id, status=target, changed_at=now))
    await db.commit()
    return application


async def change_status(
    db: AsyncSession, user: User, application_id: UUID, update: ApplicationStatusUpdate,
) -> JobApplication:
    if update.status == ApplicationStatus.WITHDRAWN:
        raise ForbiddenException("Only the candidate can withdraw an application.")
    row = (await db.execute(
        select(JobApplication, Job.posted_by).join(Job)
        .where(JobApplication.id == application_id)
        .with_for_update(of=JobApplication)
    )).one_or_none()
    if not row:
        raise NotFoundException("Application")
    application, owner_id = row
    if owner_id != user.id and user.role != UserRole.ADMIN:
        raise ForbiddenException("Access denied")
    return await _transition(db, application, update.status, update.expected_status)


async def withdraw_application(
    db: AsyncSession, candidate: User, application_id: UUID, expected: ApplicationStatus,
) -> JobApplication:
    if candidate.role != UserRole.CANDIDATE:
        raise ForbiddenException("Only candidates can withdraw applications.")
    application = await db.scalar(
        select(JobApplication)
        .where(JobApplication.id == application_id, JobApplication.candidate_id == candidate.id)
        .with_for_update()
    )
    if not application:
        raise NotFoundException("Application")
    if not application.can_withdraw:
        raise ConflictException("Only applications in progress can be withdrawn.")
    return await _transition(db, application, ApplicationStatus.WITHDRAWN, expected)
