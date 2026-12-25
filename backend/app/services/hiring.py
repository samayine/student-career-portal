from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import contains_eager

from app.models.job import ApplicationStatus, Job, JobApplication, JobStatus
from app.models.user import User
from app.schemas.job import ApplicationReadWithCandidate, CandidatePage, HiringSummary
from app.utils.exceptions import BadRequestException

HIRING_STAGES = tuple(stage for stage in ApplicationStatus if stage != ApplicationStatus.WITHDRAWN)
CandidateSort = Literal["newest", "oldest", "name"]


def open_posting():
    return (Job.status == JobStatus.ACTIVE) & (Job.deadline.is_(None) | (Job.deadline > func.now()))


def validate_posting(job: Job, *, check_deadline: bool) -> None:
    if job.salary_min is not None and job.salary_max is not None and job.salary_min > job.salary_max:
        raise BadRequestException("Maximum salary must be at least the minimum salary.")
    if check_deadline and job.deadline and job.deadline <= datetime.now(UTC):
        raise BadRequestException("Choose a future application deadline or clear the date.")


async def hiring_summary(db: AsyncSession, owner_id: UUID) -> HiringSummary:
    postings, open_postings = (await db.execute(
        select(func.count(Job.id), func.count(Job.id).filter(open_posting()))
        .where(Job.posted_by == owner_id)
    )).one()

    since = datetime.now(UTC) - timedelta(days=7)
    rows = await db.execute(
        select(
            JobApplication.status,
            func.count(),
            func.count().filter(JobApplication.applied_at >= since),
        )
        .join(Job)
        .where(Job.posted_by == owner_id, JobApplication.visible_to_employers)
        .group_by(JobApplication.status)
    )
    stages = dict.fromkeys(HIRING_STAGES, 0)
    recent = 0
    for stage, total, new in rows:
        stages[stage] = total
        recent += new
    return HiringSummary(
        postings=postings, open_postings=open_postings, last_seven_days=recent, stages=stages
    )


async def candidate_page(
    db: AsyncSession, job_id: UUID, query: str, stage: ApplicationStatus | None,
    sort: CandidateSort, skip: int, limit: int,
) -> CandidatePage:
    # Count the search matches in every stage before applying the selected stage.
    if stage == ApplicationStatus.WITHDRAWN:
        raise BadRequestException("Withdrawn applications are outside the hiring pipeline.")
    filters = [JobApplication.job_id == job_id, JobApplication.visible_to_employers]
    name = func.concat(User.first_name, " ", User.last_name)
    query = query.strip()
    if query:
        filters.append(name.icontains(query, autoescape=True) | User.email.icontains(query, autoescape=True))

    rows = await db.execute(
        select(JobApplication.status, func.count())
        .join(JobApplication.candidate)
        .where(*filters)
        .group_by(JobApplication.status)
    )
    stages = dict.fromkeys(HIRING_STAGES, 0)
    for row_stage, count in rows.all():
        stages[row_stage] = count
    if stage:
        filters.append(JobApplication.status == stage)
    ordering = {
        "name": func.lower(name),
        "oldest": JobApplication.applied_at.asc(),
        "newest": JobApplication.applied_at.desc(),
    }
    items = await db.scalars(
        select(JobApplication)
        .join(JobApplication.candidate)
        .options(contains_eager(JobApplication.candidate).defer(User.hashed_password))
        .where(*filters)
        .order_by(ordering[sort], JobApplication.id)
        .offset(skip).limit(limit)
    )
    return CandidatePage(
        items=[ApplicationReadWithCandidate.model_validate(item) for item in items.all()],
        stages=stages,
        total=stages[stage] if stage else sum(stages.values()),
    )
