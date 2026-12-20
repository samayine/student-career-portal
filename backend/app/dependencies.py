from uuid import UUID

from fastapi import Depends
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.utils.exceptions import UnauthorizedException
from app.utils.security import decode_token

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="api/auth/login")
optional_scheme = OAuth2PasswordBearer(tokenUrl="api/auth/login", auto_error=False)


async def get_current_user(
    token: str = Depends(oauth2_scheme), db: AsyncSession = Depends(get_db)
) -> User:
    payload = decode_token(token)
    if not payload or payload.get("type") != "access" or not payload.get("exp"):
        raise UnauthorizedException()
    try:
        user_id = UUID(str(payload.get("sub")))
    except ValueError:
        raise UnauthorizedException() from None

    user = await db.get(User, user_id)
    if user is None or not user.is_active:
        raise UnauthorizedException()
    return user


async def get_optional_current_user(
    token: str | None = Depends(optional_scheme), db: AsyncSession = Depends(get_db)
) -> User | None:
    if not token:
        return None
    try:
        return await get_current_user(token, db)
    except UnauthorizedException:
        return None
