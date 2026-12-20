from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.job import Job, JobApplication, JobStatus
from app.models.user import User, UserRole
from app.schemas.job import ApplicationCreate
from app.services.resumes import validate_resume
from app.utils.exceptions import (
    BadRequestException, ConflictException, ForbiddenException, NotFoundException,
)


async def submit_application(
    db: AsyncSession, student: User, job_id: UUID, data: ApplicationCreate
) -> JobApplication:
    if student.role != UserRole.STUDENT:
        raise ForbiddenException("Only students can apply to jobs")

    # Concurrent applicants may read together. Closing the posting must wait.
    job = await db.scalar(select(Job).where(Job.id == job_id).with_for_update(read=True))
    if not job or job.status == JobStatus.DRAFT:
        raise NotFoundException("Job")
    if job.status != JobStatus.ACTIVE or (job.deadline and job.deadline <= datetime.now(timezone.utc)):
        raise BadRequestException("This job is no longer accepting applications")
    await validate_resume(db, student.id, data.resume_url)

    statement = (
        insert(JobApplication)
        .values(**data.model_dump(), job_id=job_id, student_id=student.id)
        .on_conflict_do_nothing(constraint="uq_application_job_student")
        .returning(JobApplication)
    )
    application = await db.scalar(statement)
    if application is None:
        raise ConflictException("You have already applied to this job")
    await db.commit()
    return application
