from fastapi import APIRouter, Cookie, Depends, Response, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.routers.oauth import router as oauth_router
from app.schemas.token import Token
from app.schemas.user import UserCreate, UserRead
from app.services.auth import (
    clear_refresh_cookie,
    issue_session,
    revoke_session,
    rotate_session,
    set_refresh_cookie,
)
from app.utils.exceptions import BadRequestException, UnauthorizedException
from app.utils.rate_limit import rate_limit
from app.utils.security import hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["Authentication"])
router.include_router(oauth_router)


@router.post(
    "/register",
    response_model=UserRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("register", 5, 60))],
)
async def register(user_in: UserCreate, db: AsyncSession = Depends(get_db)):
    """Register a new user."""
    result = await db.execute(select(User).where(User.email == user_in.email))
    if result.scalar_one_or_none():
        raise BadRequestException(detail="Email already registered")

    db_user = User(
        email=user_in.email,
        hashed_password=await run_in_threadpool(hash_password, user_in.password),
        first_name=user_in.first_name,
        last_name=user_in.last_name,
        role=user_in.role,
    )

    db.add(db_user)
    await db.commit()
    await db.refresh(db_user)

    return db_user


@router.post(
    "/login",
    response_model=Token,
    dependencies=[Depends(rate_limit("login", 10, 60))],
)
async def login(
    response: Response,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: AsyncSession = Depends(get_db),
):
    """OAuth2-compatible password login returning an access token and HTTP-only refresh cookie."""
    result = await db.execute(select(User).where(User.email == form_data.username))
    user = result.scalar_one_or_none()

    if not user or not await run_in_threadpool(verify_password, form_data.password, user.hashed_password):
        raise UnauthorizedException(detail="Incorrect email or password")

    if not user.is_active:
        raise BadRequestException(detail="Inactive user")

    access_token, refresh_token = await issue_session(db, user)
    set_refresh_cookie(response, refresh_token)
    response.headers["Cache-Control"] = "no-store"
    return {"access_token": access_token, "token_type": "bearer"}


@router.post(
    "/refresh",
    response_model=Token,
    dependencies=[Depends(rate_limit("refresh", 30, 60))],
)
async def refresh(
    response: Response,
    refresh_token: str | None = Cookie(None),
    db: AsyncSession = Depends(get_db),
):
    """Rotate the HTTP-only refresh cookie and issue a fresh access token."""
    if not refresh_token:
        raise UnauthorizedException("Missing refresh session")
    try:
        access_token, next_refresh = await rotate_session(db, refresh_token)
    except UnauthorizedException:
        clear_refresh_cookie(response)
        raise
    set_refresh_cookie(response, next_refresh)
    response.headers["Cache-Control"] = "no-store"
    return {"access_token": access_token, "token_type": "bearer"}


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    response: Response,
    refresh_token: str | None = Cookie(None),
    db: AsyncSession = Depends(get_db),
):
    """Revoke the current refresh session and clear its cookie."""
    await revoke_session(db, refresh_token)
    clear_refresh_cookie(response)


@router.get("/me", response_model=UserRead)
async def get_me(current_user: User = Depends(get_current_user)):
    """Get current logged in user."""
    return current_user
