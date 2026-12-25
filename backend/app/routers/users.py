from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import CandidateProfile, User, UserRole
from app.schemas.user import (
    CandidateProfileRead,
    CandidateProfileUpdate,
    UserRead,
    UserReadWithProfile,
    UserUpdate,
)
from app.services.resumes import validate_resume
from app.utils.exceptions import ForbiddenException

router = APIRouter(prefix="/users", tags=["Users"])

@router.patch("/me/account", response_model=UserRead)
async def update_my_account(
    account_update: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Update basic account details (first name, last name).
    """
    update_data = account_update.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(current_user, key, value)
        
    await db.commit()
    await db.refresh(current_user)
    return current_user

@router.get("/me/profile", response_model=UserReadWithProfile)
async def get_my_profile(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Get the current user's profile.
    """
    result = await db.execute(
        select(User)
        .options(selectinload(User.profile))
        .where(User.id == current_user.id)
    )
    user = result.scalar_one()
    return user

@router.patch("/me/profile", response_model=CandidateProfileRead)
async def update_my_profile(
    profile_update: CandidateProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Update candidate profile."""
    if current_user.role != UserRole.CANDIDATE:
        raise ForbiddenException(detail="Only candidates have profiles")

    await validate_resume(db, current_user.id, profile_update.default_resume_url)
    result = await db.execute(select(CandidateProfile).where(CandidateProfile.user_id == current_user.id))
    profile = result.scalar_one_or_none()

    if not profile:
        profile = CandidateProfile(user_id=current_user.id)
        db.add(profile)
        
    update_data = profile_update.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(profile, key, value)
        
    await db.commit()
    await db.refresh(profile)
    return profile
