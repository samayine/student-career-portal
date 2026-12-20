from typing import Literal
from urllib.parse import urlencode

import httpx
from pydantic import BaseModel, EmailStr

from app.config import settings

Provider = Literal["google", "github"]


class Identity(BaseModel):
    email: EmailStr
    first_name: str
    last_name: str


def credentials(provider: Provider) -> tuple[str, str]:
    if provider == "google":
        return settings.GOOGLE_CLIENT_ID, settings.GOOGLE_CLIENT_SECRET
    return settings.GITHUB_CLIENT_ID, settings.GITHUB_CLIENT_SECRET


def callback_url(provider: Provider) -> str:
    return f"{settings.BACKEND_URL}/api/auth/oauth/{provider}/callback"


def authorization_url(provider: Provider, state: str) -> str:
    google = provider == "google"
    base = ("https://accounts.google.com/o/oauth2/v2/auth" if google
            else "https://github.com/login/oauth/authorize")
    params = urlencode({
        "client_id": credentials(provider)[0],
        "redirect_uri": callback_url(provider),
        "response_type": "code",
        "scope": "openid email profile" if google else "user:email read:user",
        "state": state,
    })
    return f"{base}?{params}"


async def verified_identity(provider: Provider, code: str) -> Identity:
    client_id, secret = credentials(provider)
    google = provider == "google"
    endpoint = ("https://oauth2.googleapis.com/token" if google
                else "https://github.com/login/oauth/access_token")
    async with httpx.AsyncClient(headers={"Accept": "application/json"}) as client:
        response = await client.post(endpoint, data={
            "code": code,
            "client_id": client_id,
            "client_secret": secret,
            "redirect_uri": callback_url(provider),
            "grant_type": "authorization_code",
        })
        token = response.raise_for_status().json()["access_token"]
        client.headers["Authorization"] = f"Bearer {token}"
        if google:
            response = await client.get("https://openidconnect.googleapis.com/v1/userinfo")
            profile = response.raise_for_status().json()
            if profile.get("email_verified") is not True:
                raise ValueError("Unverified email")
            return Identity(
                email=profile["email"],
                first_name=profile.get("given_name") or "Google",
                last_name=profile.get("family_name") or "User",
            )

        response = await client.get("https://api.github.com/user/emails")
        emails = response.raise_for_status().json()
        email = next((item["email"] for item in emails
                      if item.get("primary") and item.get("verified")), None)
        if not email:
            raise ValueError("No verified primary email")
        response = await client.get("https://api.github.com/user")
        profile = response.raise_for_status().json()
        first, _, last = (profile.get("name") or profile["login"]).partition(" ")
        return Identity(email=email, first_name=first, last_name=last or "User")
