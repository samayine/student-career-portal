from typing import List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy import func, select, delete
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.dependencies import get_current_user, get_optional_current_user
from app.models.job import Company, Job, JobApplication, JobStatus, JobType, saved_jobs
from app.models.user import User, UserRole
from app.schemas.job import (
    CompanyCreate,
    CompanyRead,
    HiringSummary,
    JobCreate,
    JobListItem,
    JobRead,
    JobUpdate,
)
from app.services.hiring import hiring_summary, open_posting, validate_posting
from app.utils.exceptions import BadRequestException, ForbiddenException, NotFoundException, UnauthorizedException

router = APIRouter(prefix="/jobs", tags=["Jobs"])
company_router = APIRouter(prefix="/companies", tags=["Companies"])


# ─── Helper ───────────────────────────────────────────────────────────────────

async def _get_job_or_404(job_id: UUID, db: AsyncSession, *, lock: bool = False) -> Job:
    statement = select(Job).options(selectinload(Job.company)).where(Job.id == job_id)
    if lock:
        statement = statement.with_for_update()
    result = await db.execute(statement)
    job = result.scalar_one_or_none()
    if not job:
        raise NotFoundException(detail="Job not found")
    return job


# ─── Company Endpoints ────────────────────────────────────────────────────────

@company_router.post("", response_model=CompanyRead, status_code=status.HTTP_201_CREATED)
async def create_company(
    company_in: CompanyCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Create a company profile. Only employers can do this."""
    if current_user.role not in (UserRole.EMPLOYER, UserRole.ADMIN):
        raise ForbiddenException(detail="Only employers can create a company profile")

    # Check if employer already has a company
    stmt = select(Company).where(Company.owner_id == current_user.id)
    result = await db.execute(stmt)
    if result.scalar_one_or_none():
        raise BadRequestException(detail="You already have a company profile")

    company = Company(**company_in.model_dump(), owner_id=current_user.id)
    db.add(company)
    await db.commit()
    await db.refresh(company)
    return company


@company_router.get("", response_model=List[CompanyRead])
async def list_companies(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Company).order_by(Company.name))
    return result.scalars().all()


@company_router.get("/me", response_model=CompanyRead)
async def get_my_company(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get the current employer's company."""
    await db.refresh(current_user, ["company"])
    if not current_user.company:
        raise NotFoundException(detail="You don't have a company profile yet")
    return current_user.company


# ─── Job Listing & Detail ─────────────────────────────────────────────────────

@router.get("", response_model=List[JobListItem])
async def list_jobs(
    response: Response,
    sort: Literal["newest", "salary", "applicants"] = "newest",
    keyword: Optional[str] = Query(None, description="Search in title, description or company"),
    location: Optional[str] = Query(None),
    job_type: Optional[JobType] = Query(None),
    is_remote: Optional[bool] = Query(None),
    posted_by_me: Optional[bool] = Query(False),
    posting_state: Literal["open", "closed", "expired", "draft"] | None = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List active jobs with optional filters."""
    q = select(Job).options(selectinload(Job.company))
    if posted_by_me:
        if current_user is None:
            raise UnauthorizedException()
        if current_user.role not in (UserRole.EMPLOYER, UserRole.ADMIN):
            raise ForbiddenException()
        q = q.where(Job.posted_by == current_user.id)
        if posting_state:
            q = q.where({
                "open": open_posting(),
                "expired": (Job.status == JobStatus.ACTIVE) & (Job.deadline <= func.now()),
                "closed": Job.status == JobStatus.CLOSED,
                "draft": Job.status == JobStatus.DRAFT,
            }[posting_state])
    else:
        q = q.where(open_posting())

    if keyword:
        q = q.where(
            Job.title.icontains(keyword, autoescape=True)
            | Job.description.icontains(keyword, autoescape=True)
            | Job.company.has(Company.name.icontains(keyword, autoescape=True))
        )
    if location:
        q = q.where(Job.location.icontains(location, autoescape=True))
    if job_type:
        q = q.where(Job.job_type == job_type)
    if is_remote is not None:
        q = q.where(Job.is_remote == is_remote)

    count = await db.scalar(q.with_only_columns(func.count(Job.id)))
    response.headers["X-Total-Count"] = str(count)
    if sort == "salary":
        q = q.order_by(func.coalesce(Job.salary_max, Job.salary_min).desc().nulls_last())
    elif sort == "applicants":
        q = q.order_by(Job.application_count.desc())
    q = q.order_by(Job.created_at.desc(), Job.id).offset(skip).limit(limit)
    return (await db.scalars(q)).all()


@router.get("/{job_id}", response_model=JobRead)
async def get_job(
    job_id: UUID,
    current_user: User | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
):
    job = await _get_job_or_404(job_id, db)
    if job.status == JobStatus.DRAFT and (
        not current_user or (job.posted_by != current_user.id and current_user.role != UserRole.ADMIN)
    ):
        raise NotFoundException("Job")
    result = JobRead.model_validate(job)
    if current_user and current_user.role == UserRole.STUDENT:
        applied = select(JobApplication.status).where(
            JobApplication.student_id == current_user.id, JobApplication.job_id == job.id
        )
        saved = select(saved_jobs).where(
            saved_jobs.c.user_id == current_user.id, saved_jobs.c.job_id == job.id
        )
        result.application_status, result.is_saved = (
            await db.execute(select(applied.scalar_subquery(), saved.exists()))
        ).one()
        result.has_applied = result.application_status is not None
    return result


# ─── Job Management (Employers) ───────────────────────────────────────────────

@router.post("", response_model=JobRead, status_code=status.HTTP_201_CREATED)
async def create_job(
    job_in: JobCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Post a new job. Employer only."""
    if current_user.role not in (UserRole.EMPLOYER, UserRole.ADMIN):
        raise ForbiddenException(detail="Only employers can post jobs")

    # Verify employer owns the company
    result = await db.execute(select(Company).where(Company.id == job_in.company_id))
    company = result.scalar_one_or_none()
    if not company:
        raise NotFoundException(detail="Company not found")
    if company.owner_id != current_user.id and current_user.role != UserRole.ADMIN:
        raise ForbiddenException(detail="You can only post jobs for your own company")

    job = Job(**job_in.model_dump(), posted_by=current_user.id)
    validate_posting(job, check_deadline=True)
    db.add(job)
    await db.commit()

    return await _get_job_or_404(job.id, db)


@router.put("/{job_id}", response_model=JobRead)
async def update_job(
    job_id: UUID,
    job_update: JobUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update a job posting. Only the poster or admin can update."""
    job = await _get_job_or_404(job_id, db, lock=True)

    if job.posted_by != current_user.id and current_user.role != UserRole.ADMIN:
        raise ForbiddenException(detail="You can only edit your own job postings")

    update_data = job_update.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(job, key, value)

    validate_posting(
        job, check_deadline="deadline" in update_data or job_update.status == JobStatus.ACTIVE
    )
    await db.commit()
    await db.refresh(job)
    return job


@router.delete("/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_job(
    job_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Soft-delete (close) a job. Only poster or admin."""
    job = await _get_job_or_404(job_id, db, lock=True)

    if job.posted_by != current_user.id and current_user.role != UserRole.ADMIN:
        raise ForbiddenException(detail="You can only delete your own job postings")

    job.status = JobStatus.CLOSED
    await db.commit()


# ─── Save / Bookmark Jobs (Students) ─────────────────────────────────────────

me_router = APIRouter(prefix="/me", tags=["Me"])


@me_router.get("/hiring-summary", response_model=HiringSummary)
async def get_hiring_summary(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """All postings owned by this employer, independent of listing filters or page."""
    if current_user.role not in (UserRole.EMPLOYER, UserRole.ADMIN):
        raise ForbiddenException()
    return await hiring_summary(db, current_user.id)


@router.post("/{job_id}/save", status_code=status.HTTP_204_NO_CONTENT)
async def save_job(
    job_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Bookmark a job. Students only."""
    if current_user.role != UserRole.STUDENT:
        raise ForbiddenException(detail="Only students can save jobs")
    job = await _get_job_or_404(job_id, db)

    if job.status == JobStatus.DRAFT:
        raise NotFoundException("Job")
    await db.execute(
        insert(saved_jobs).values(user_id=current_user.id, job_id=job.id).on_conflict_do_nothing()
    )
    await db.commit()


@router.delete("/{job_id}/save", status_code=status.HTTP_204_NO_CONTENT)
async def unsave_job(
    job_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Remove a job bookmark."""
    await db.execute(
        delete(saved_jobs).where(
            saved_jobs.c.user_id == current_user.id,
            saved_jobs.c.job_id == job_id,
        )
    )
    await db.commit()


@me_router.get("/saved-jobs", response_model=List[JobListItem])
async def list_saved_jobs(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get all jobs bookmarked by the current student."""
    result = await db.execute(
        select(Job)
        .join(saved_jobs, saved_jobs.c.job_id == Job.id)
        .options(selectinload(Job.company))
        .where(saved_jobs.c.user_id == current_user.id, Job.status != JobStatus.DRAFT)
        .order_by(saved_jobs.c.created_at.desc())
    )
    return result.scalars().all()
