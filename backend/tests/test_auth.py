import unittest
from unittest.mock import AsyncMock, patch
from urllib.parse import parse_qs, urlparse
from uuid import uuid4

from httpx import ASGITransport, AsyncClient

from app.config import settings
from app.database import get_db
from app.main import app
from app.models.user import User, UserRole
from app.services.oauth import Identity
from app.utils.security import create_access_token, create_refresh_token, decode_token


class AuthTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.db = AsyncMock()
        async def mock_db():
            return self.db

        app.dependency_overrides[get_db] = mock_db
        self.addCleanup(app.dependency_overrides.clear)
        self.client = AsyncClient(transport=ASGITransport(app=app), base_url=settings.BACKEND_URL)
        self.addAsyncCleanup(self.client.aclose)
        self.enterContext(patch.object(settings, "GOOGLE_CLIENT_ID", "client"))
        self.enterContext(patch.object(settings, "GOOGLE_CLIENT_SECRET", "secret"))

    async def test_public_roles_and_password_validation(self):
        data = {"first_name": "Sam", "last_name": "A", "email": "sam@example.org", "password": "long enough"}
        for invalid in ({"role": "admin"}, {"password": "short"}, {"password": "é" * 37}):
            result = await self.client.post("/api/auth/register", json=data | invalid)
            self.assertEqual(result.status_code, 422)
        result = await self.client.get("/api/auth/oauth/google/authorize?role=admin")
        self.assertEqual(result.status_code, 422)
        self.db.execute.assert_not_called()

    async def test_only_access_tokens_with_uuid_subjects_reach_db(self):
        for token in (create_refresh_token({"sub": str(uuid4())}), create_access_token({"sub": "bad"})):
            result = await self.client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
            self.assertEqual(result.status_code, 401)
        self.db.get.assert_not_called()

    async def start_login(self):
        start = await self.client.get("/api/auth/oauth/google/authorize?role=employer")
        return parse_qs(urlparse(start.headers["location"]).query)["state"][0]

    async def test_disabled_provider_and_invalid_callback(self):
        with patch.object(settings, "GOOGLE_CLIENT_ID", ""):
            result = await self.client.get("/api/auth/oauth/google/authorize")
            self.assertIn("provider_unavailable", result.headers["location"])
        for code, tamper in (("", False), ("code", True)):
            state = await self.start_login()
            if tamper:
                state = state.replace("employer", "candidate")
            result = await self.client.get(
                "/api/auth/oauth/google/callback", params={"code": code, "state": state}
            )
            self.assertIn("oauth_failed", result.headers["location"])
        with patch("app.routers.oauth.verified_identity", side_effect=ValueError("Unverified email")):
            state = await self.start_login()
            result = await self.client.get(
                "/api/auth/oauth/google/callback", params={"code": "bad-code", "state": state}
            )
            self.assertIn("oauth_failed", result.headers["location"])
        self.db.scalar.assert_not_called()

    async def test_session_handoff_preserves_existing_role_and_checks_active(self):
        user = User(id=uuid4(), role=UserRole.CANDIDATE, is_active=False)
        self.db.scalar.return_value = user
        identity = Identity(email="sam@example.org", first_name="Sam", last_name="A")
        with (
            patch("app.routers.oauth.verified_identity", return_value=identity),
            patch("app.routers.oauth.issue_session", new_callable=AsyncMock) as issue,
        ):
            for active in (False, True):
                user.is_active = active
                issue.return_value = (create_access_token({"sub": str(user.id), "role": user.role}), "refresh")
                result = await self.client.get(
                    "/api/auth/oauth/google/callback",
                    params={"code": "code", "state": await self.start_login()},
                )
                if not active:
                    self.assertIn("oauth_failed", result.headers["location"])
                    self.assertNotIn("oauth_session", result.cookies)
        self.assertEqual(result.headers["location"], f"{settings.FRONTEND_URL}/auth/callback")
        self.assertIn("refresh_token", result.cookies)
        session = await self.client.post("/api/auth/oauth/session")
        payload = decode_token(session.json()["access_token"])
        assert payload is not None
        self.assertEqual(payload["role"], "candidate")
        self.assertEqual((await self.client.post("/api/auth/oauth/session")).status_code, 401)
