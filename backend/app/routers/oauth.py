import secrets

import httpx
from fastapi import APIRouter, Cookie, Depends, Response
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.config import settings
from app.database import get_db
from app.models.user import User, UserRole
from app.schemas.user import PublicRole
from app.services.oauth import Provider, authorization_url, credentials, verified_identity
from app.utils.exceptions import UnauthorizedException
from app.utils.security import create_access_token, hash_password

router = APIRouter(prefix="/oauth", tags=["Authentication"])
COOKIE_PATH = "/api/auth/oauth"


def redirect(path: str) -> RedirectResponse:
    response = RedirectResponse(f"{settings.FRONTEND_URL}{path}", status_code=303)
    response.delete_cookie("oauth_state", path=COOKIE_PATH)
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@router.get("/{provider}/authorize")
async def authorize(provider: Provider, role: PublicRole = UserRole.STUDENT):
    if not all(credentials(provider)):
        return redirect("/login?error=provider_unavailable")

    state = f"{provider}.{role.value}.{secrets.token_urlsafe(32)}"
    response = RedirectResponse(authorization_url(provider, state))
    response.set_cookie(
        "oauth_state", state, max_age=600, path=COOKIE_PATH,
        httponly=True, secure=settings.BACKEND_URL.startswith("https:"), samesite="lax",
    )
    return response


@router.get("/{provider}/callback")
async def callback(
    provider: Provider,
    code: str = "",
    state: str = "",
    oauth_state: str = Cookie(""),
    db: AsyncSession = Depends(get_db),
):
    source, _, remainder = state.partition(".")
    role, _, nonce = remainder.partition(".")
    if (
        not code or code.startswith("dev_mock_") or not all(credentials(provider))
        or source != provider or role not in ("student", "employer") or not nonce
        or not secrets.compare_digest(state.encode(), oauth_state.encode())
    ):
        return redirect("/login?error=oauth_failed")

    try:
        identity = await verified_identity(provider, code)
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        return redirect("/login?error=oauth_failed")

    user = await db.scalar(select(User).where(User.email == identity.email))
    if user is None:
        user = User(
            **identity.model_dump(), role=UserRole(role),
            hashed_password=await run_in_threadpool(hash_password, secrets.token_urlsafe(32)),
        )
        db.add(user)
        await db.commit()
    if not user.is_active:
        return redirect("/login?error=oauth_failed")

    response = redirect("/auth/callback")
    response.set_cookie(
        "oauth_session", create_access_token({"sub": str(user.id), "role": user.role}),
        max_age=60, path=f"{COOKIE_PATH}/session", httponly=True,
        secure=settings.BACKEND_URL.startswith("https:"), samesite="strict",
    )
    return response


@router.post("/session")
async def session(response: Response, oauth_session: str | None = Cookie(None)):
    """Hand off the access token to the SPA without placing it in the redirect URL."""
    if not oauth_session:
        raise UnauthorizedException()
    response.delete_cookie("oauth_session", path=f"{COOKIE_PATH}/session")
    response.headers["Cache-Control"] = "no-store"
    return {"access_token": oauth_session}
