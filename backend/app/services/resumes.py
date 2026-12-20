from pathlib import Path
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.job import JobApplication
from app.models.user import StudentProfile
from app.utils.exceptions import BadRequestException


def resume_path(student_id: UUID, filename: str) -> Path:
    return Path(settings.UPLOAD_DIR) / str(student_id) / filename


def valid_filename(filename: str) -> bool:
    try:
        return filename == f"{UUID(filename[:-4])}.pdf"
    except ValueError:
        return False


async def owned_resume(db: AsyncSession, student_id: UUID, url: str) -> Path | None:
    """Old uploads are flat files. Only honor pre-existing references by this student."""
    filename = url.removeprefix("/uploads/")
    if not url.startswith("/uploads/") or not valid_filename(filename):
        return None
    path = resume_path(student_id, filename)
    if path.is_file():
        return path
    legacy = Path(settings.UPLOAD_DIR) / filename
    if legacy.is_file():
        profile = select(StudentProfile.id).where(
            StudentProfile.user_id == student_id, StudentProfile.default_resume_url == url
        )
        submitted = select(JobApplication.id).where(
            JobApplication.student_id == student_id, JobApplication.resume_url == url
        )
        if await db.scalar(select(profile.exists() | submitted.exists())):
            return legacy
    return None


async def validate_resume(db: AsyncSession, student_id: UUID, url: str | None):
    if url and not await owned_resume(db, student_id, url):
        raise BadRequestException("Choose a PDF you uploaded or upload a new one.")
