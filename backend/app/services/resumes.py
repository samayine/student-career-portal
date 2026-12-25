from pathlib import Path
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.job import JobApplication
from app.models.user import CandidateProfile
from app.utils.exceptions import BadRequestException


def resume_path(candidate_id: UUID, filename: str) -> Path:
    return Path(settings.UPLOAD_DIR) / str(candidate_id) / filename


def valid_filename(filename: str) -> bool:
    try:
        return filename == f"{UUID(filename[:-4])}.pdf"
    except ValueError:
        return False


async def owned_resume(db: AsyncSession, candidate_id: UUID, url: str) -> Path | None:
    """Old uploads are flat files. Only honor pre-existing references by this candidate."""
    filename = url.removeprefix("/uploads/")
    if not url.startswith("/uploads/") or not valid_filename(filename):
        return None
    path = resume_path(candidate_id, filename)
    if path.is_file():
        return path
    legacy = Path(settings.UPLOAD_DIR) / filename
    if legacy.is_file():
        profile = select(CandidateProfile.id).where(
            CandidateProfile.user_id == candidate_id, CandidateProfile.default_resume_url == url
        )
        submitted = select(JobApplication.id).where(
            JobApplication.candidate_id == candidate_id, JobApplication.resume_url == url
        )
        if await db.scalar(select(profile.exists() | submitted.exists())):
            return legacy
    return None


async def validate_resume(db: AsyncSession, candidate_id: UUID, url: str | None):
    if url and not await owned_resume(db, candidate_id, url):
        raise BadRequestException("Choose a PDF you uploaded or upload a new one.")
