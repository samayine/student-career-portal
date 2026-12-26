from pathlib import Path
from uuid import UUID, uuid4

import aiofiles
from fastapi import APIRouter, Depends, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.dependencies import get_current_user
from app.models.job import Job, JobApplication
from app.models.user import User, UserRole
from app.services.resumes import owned_resume, resume_path, valid_filename
from app.utils.exceptions import BadRequestException, NotFoundException
from app.utils.rate_limit import rate_limit

router = APIRouter(tags=["Uploads"])


def image_type(header: bytes) -> str | None:
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if header.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if header.startswith(b"RIFF") and header[8:12] == b"WEBP":
        return "webp"
    return None


@router.get("/logos/{filename}", response_class=FileResponse)
async def logo(filename: str):
    stem, _, ext = filename.partition(".")
    try:
        if str(UUID(stem)) != stem or ext.lower() not in {"jpg", "jpeg", "png", "webp"}:
            raise ValueError
    except ValueError:
        raise NotFoundException("Logo") from None
    path = Path(settings.UPLOAD_DIR) / filename
    if not path.is_file():
        raise NotFoundException("Logo")
    async with aiofiles.open(path, "rb") as file:
        kind = image_type(await file.read(12))
    if not kind:
        raise NotFoundException("Logo")
    return FileResponse(path, media_type=f"image/{kind}", headers={"X-Content-Type-Options": "nosniff"})


@router.post("/upload", status_code=201, dependencies=[Depends(rate_limit("upload", 20, 60))])
async def upload_file(file: UploadFile, current_user: User = Depends(get_current_user)):
    limit = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if file.size is not None and file.size > limit:
        raise HTTPException(413, "File exceeds the upload limit")
    header = await file.read(12)
    if current_user.role == UserRole.CANDIDATE:
        if file.content_type != "application/pdf" or not header.startswith(b"%PDF-"):
            raise BadRequestException("Choose a PDF résumé")
        path = resume_path(current_user.id, f"{uuid4()}.pdf")
    else:
        kind = image_type(header)
        if not kind or file.content_type != f"image/{kind}":
            raise BadRequestException("Choose a PNG, JPEG or WebP logo")
        path = Path(settings.UPLOAD_DIR) / f"{uuid4()}.{kind}"
    path.parent.mkdir(parents=True, exist_ok=True)
    await file.seek(0)
    complete = False
    try:
        async with aiofiles.open(path, "xb") as target:
            size = 0
            while chunk := await file.read(65536):
                size += len(chunk)
                if size > limit:
                    raise HTTPException(413, "File exceeds the upload limit")
                await target.write(chunk)
        complete = True
    finally:
        if not complete:
            path.unlink(missing_ok=True)
    return {"url": f"/uploads/{path.name}"}


@router.get("/resumes/{filename}", response_class=FileResponse)
async def download_resume(
    filename: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not valid_filename(filename):
        raise NotFoundException("Résumé")
    url = f"/uploads/{filename}"
    if current_user.role == UserRole.CANDIDATE:
        path = await owned_resume(db, current_user.id, url)
    else:
        query = select(JobApplication.candidate_id).join(Job).where(
            JobApplication.resume_url == url, JobApplication.visible_to_employers
        )
        if current_user.role != UserRole.ADMIN:
            query = query.where(Job.posted_by == current_user.id)
        candidate_id = await db.scalar(query)
        path = await owned_resume(db, candidate_id, url) if candidate_id else None
    if not path:
        raise NotFoundException("Résumé")
    return FileResponse(
        path, media_type="application/pdf", filename="resume.pdf",
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )
