from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from fastapi import Response
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.user import RefreshSession, User
from app.utils.exceptions import UnauthorizedException
from app.utils.security import create_access_token, create_refresh_token, decode_token, hash_token

REFRESH_COOKIE = "refresh_token"
REFRESH_COOKIE_PATH = "/api/auth"


def set_refresh_cookie(response: Response, refresh_token: str) -> None:
    response.set_cookie(
        REFRESH_COOKIE,
        refresh_token,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path=REFRESH_COOKIE_PATH,
        httponly=True,
        secure=settings.BACKEND_URL.startswith("https:"),
        samesite="lax",
    )


def clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(REFRESH_COOKIE, path=REFRESH_COOKIE_PATH)


def _new_session_record(user: User, refresh_token: str, family_id: UUID) -> RefreshSession:
    return RefreshSession(
        user_id=user.id,
        family_id=family_id,
        token_hash=hash_token(refresh_token),
        expires_at=datetime.now(UTC) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )


async def issue_session(
    db: AsyncSession, user: User, *, family_id: UUID | None = None
) -> tuple[str, str]:
    claims = {"sub": str(user.id), "role": user.role}
    access_token = create_access_token(claims)
    refresh_token = create_refresh_token(claims)
    db.add(_new_session_record(user, refresh_token, family_id or uuid4()))
    await db.commit()
    return access_token, refresh_token


async def rotate_session(db: AsyncSession, raw_token: str) -> tuple[str, str]:
    payload = decode_token(raw_token)
    if not payload or payload.get("type") != "refresh":
        raise UnauthorizedException("Session expired or invalid")

    session_hash = hash_token(raw_token)
    session = await db.scalar(
        select(RefreshSession).where(RefreshSession.token_hash == session_hash).with_for_update()
    )
    now = datetime.now(UTC)
    if session is None:
        raise UnauthorizedException("Session expired or revoked")
    if session.revoked_at is not None:
        # Presenting a previously rotated token signals theft; revoke the whole family.
        await db.execute(
            update(RefreshSession)
            .where(RefreshSession.family_id == session.family_id, RefreshSession.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        await db.commit()
        raise UnauthorizedException("Session expired or revoked")
    if session.expires_at <= now:
        session.revoked_at = now
        await db.commit()
        raise UnauthorizedException("Session expired or revoked")

    user = await db.get(User, session.user_id)
    if user is None or not user.is_active:
        session.revoked_at = now
        await db.commit()
        raise UnauthorizedException("Session expired or revoked")

    session.revoked_at = now
    claims = {"sub": str(user.id), "role": user.role}
    access_token = create_access_token(claims)
    refresh_token = create_refresh_token(claims)
    db.add(_new_session_record(user, refresh_token, session.family_id))
    await db.commit()
    return access_token, refresh_token


async def revoke_session(db: AsyncSession, raw_token: str | None) -> None:
    if not raw_token:
        return
    await db.execute(
        update(RefreshSession)
        .where(RefreshSession.token_hash == hash_token(raw_token), RefreshSession.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )
    await db.commit()
