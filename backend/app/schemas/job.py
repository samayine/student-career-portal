from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator

from app.schemas.user import UserRead
from app.models.job import ApplicationStatus, JobStatus, JobType


# ─── Company Schemas ──────────────────────────────────────────────────────────

class CompanyBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    description: Optional[str] = None
    website: Optional[str] = None
    logo_url: Optional[str] = None
    location: Optional[str] = None
    industry: Optional[str] = None


class CompanyCreate(CompanyBase):
    pass


class CompanyRead(CompanyBase):
    id: UUID
    owner_id: UUID
    created_at: datetime

    model_config = {"from_attributes": True}


# ─── Job Schemas ──────────────────────────────────────────────────────────────

class JobBase(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    description: str = Field(..., min_length=10)
    requirements: Optional[str] = None
    location: Optional[str] = Field(None, max_length=255)
    is_remote: bool = False
    job_type: JobType = JobType.FULL_TIME
    salary_min: Optional[int] = Field(None, ge=0, le=2147483647)
    salary_max: Optional[int] = Field(None, ge=0, le=2147483647)
    deadline: Optional[datetime] = None


class JobCreate(JobBase):
    model_config = ConfigDict(str_strip_whitespace=True)
    company_id: UUID
    deadline: AwareDatetime | None = None


class JobUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    title: Optional[str] = Field(None, min_length=3, max_length=255)
    description: Optional[str] = Field(None, min_length=10)
    requirements: Optional[str] = None
    location: Optional[str] = Field(None, max_length=255)
    is_remote: Optional[bool] = None
    job_type: Optional[JobType] = None
    salary_min: Optional[int] = Field(None, ge=0, le=2147483647)
    salary_max: Optional[int] = Field(None, ge=0, le=2147483647)
    deadline: AwareDatetime | None = None
    status: Optional[JobStatus] = None

    @field_validator("title", "description", "is_remote", "job_type", "status")
    @classmethod
    def reject_explicit_null(cls, value):
        if value is None:
            raise ValueError("This field cannot be cleared")
        return value


class JobRead(JobBase):
    has_applied: bool = False
    application_status: ApplicationStatus | None = None
    is_saved: bool = False
    id: UUID
    status: JobStatus
    company_id: UUID
    posted_by: UUID
    company: CompanyRead
    application_count: int = 0
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class JobListItem(BaseModel):
    """Lightweight schema for job listing pages."""
    id: UUID
    title: str
    location: Optional[str]
    is_remote: bool
    job_type: JobType
    salary_min: Optional[int]
    salary_max: Optional[int]
    status: JobStatus
    deadline: datetime | None
    company: CompanyRead
    application_count: int = 0
    created_at: datetime

    model_config = {"from_attributes": True}


# ─── Application Schemas ──────────────────────────────────────────────────────

class ApplicationCreate(BaseModel):
    cover_letter: Optional[str] = None
    resume_url: Optional[str] = None


class ApplicationStatusUpdate(BaseModel):
    status: ApplicationStatus
    expected_status: ApplicationStatus | None = None


class ApplicationWithdrawal(BaseModel):
    expected_status: ApplicationStatus


class ApplicationRead(BaseModel):
    id: UUID
    status: ApplicationStatus
    cover_letter: Optional[str]
    resume_url: Optional[str]
    job_id: UUID
    student_id: UUID
    applied_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ApplicationReadWithStudent(ApplicationRead):
    """For employer's job applications view — includes student info."""
    student: UserRead


class ApplicationChangeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    status: ApplicationStatus
    changed_at: datetime | None


class ApplicationReadWithJob(ApplicationRead):
    """For student's 'my applications' view — includes job info."""
    job: JobListItem
    can_withdraw: bool
    changes: list[ApplicationChangeRead]


class HiringSummary(BaseModel):
    postings: int
    open_postings: int
    last_seven_days: int
    stages: dict[ApplicationStatus, int]


class CandidatePage(BaseModel):
    items: list[ApplicationReadWithStudent]
    total: int
    stages: dict[ApplicationStatus, int]
