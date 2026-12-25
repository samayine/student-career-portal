from datetime import datetime
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator

from app.models.job import ApplicationStatus, JobStatus, JobType
from app.schemas.user import UserRead


class CompanyBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    description: str | None = None
    website: str | None = None
    logo_url: str | None = None
    location: str | None = None
    industry: str | None = None


class CompanyCreate(CompanyBase):
    pass


class CompanyRead(CompanyBase):
    id: UUID
    owner_id: UUID
    created_at: datetime

    model_config = {"from_attributes": True}


class JobBase(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    description: str = Field(..., min_length=10)
    requirements: str | None = None
    location: str | None = Field(None, max_length=255)
    is_remote: bool = False
    job_type: JobType = JobType.FULL_TIME
    salary_min: int | None = Field(None, ge=0, le=2147483647)
    salary_max: int | None = Field(None, ge=0, le=2147483647)
    deadline: datetime | None = None


class JobCreate(JobBase):
    model_config = ConfigDict(str_strip_whitespace=True)
    company_id: UUID
    deadline: AwareDatetime | None = None


class JobUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    title: str | None = Field(None, min_length=3, max_length=255)
    description: str | None = Field(None, min_length=10)
    requirements: str | None = None
    location: str | None = Field(None, max_length=255)
    is_remote: bool | None = None
    job_type: JobType | None = None
    salary_min: int | None = Field(None, ge=0, le=2147483647)
    salary_max: int | None = Field(None, ge=0, le=2147483647)
    deadline: AwareDatetime | None = None
    status: JobStatus | None = None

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
    location: str | None
    is_remote: bool
    job_type: JobType
    salary_min: int | None
    salary_max: int | None
    status: JobStatus
    deadline: datetime | None
    company: CompanyRead
    application_count: int = 0
    created_at: datetime

    model_config = {"from_attributes": True}


class ApplicationCreate(BaseModel):
    cover_letter: str | None = None
    resume_url: str | None = None


class ApplicationStatusUpdate(BaseModel):
    status: ApplicationStatus
    expected_status: ApplicationStatus | None = None


class ApplicationWithdrawal(BaseModel):
    expected_status: ApplicationStatus


class ApplicationRead(BaseModel):
    id: UUID
    status: ApplicationStatus
    cover_letter: str | None
    resume_url: str | None
    job_id: UUID
    candidate_id: UUID
    applied_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ApplicationReadWithCandidate(ApplicationRead):
    """Application record paired with applicant user details."""
    candidate: UserRead


class ApplicationChangeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    status: ApplicationStatus
    changed_at: datetime | None


class ApplicationReadWithJob(ApplicationRead):
    """Application record paired with job summary and history."""
    job: JobListItem
    can_withdraw: bool
    changes: list[ApplicationChangeRead]


class HiringSummary(BaseModel):
    postings: int
    open_postings: int
    last_seven_days: int
    stages: dict[ApplicationStatus, int]


class CandidatePage(BaseModel):
    items: list[ApplicationReadWithCandidate]
    total: int
    stages: dict[ApplicationStatus, int]
