import unittest
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

import jwt
from httpx import ASGITransport, AsyncClient

from app.config import settings
from app.database import get_db
from app.main import app
from app.models.user import RefreshSession, User, UserRole
from app.services.auth import rotate_session
from app.utils.exceptions import UnauthorizedException
from app.utils.rate_limit import limiter
from app.utils.security import create_access_token, create_refresh_token, decode_token, hash_token


class SecurityTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        limiter.reset()

    def test_jwt_includes_standard_claims_and_enforces_issuer_audience(self):
        token = create_access_token({"sub": str(uuid4()), "role": "candidate"})
        payload = decode_token(token)
        assert payload is not None
        for claim in ("sub", "exp", "iat", "nbf", "iss", "aud", "jti", "type"):
            self.assertIn(claim, payload)
        self.assertEqual(payload["iss"], settings.JWT_ISSUER)
        self.assertEqual(payload["aud"], settings.JWT_AUDIENCE)
        self.assertEqual(payload["type"], "access")

        wrong_aud = jwt.encode(
            {**payload, "aud": "other-client"},
            settings.SECRET_KEY,
            algorithm=settings.ALGORITHM,
        )
        self.assertIsNone(decode_token(wrong_aud))

        missing_jti = {k: v for k, v in payload.items() if k != "jti"}
        self.assertIsNone(decode_token(jwt.encode(missing_jti, settings.SECRET_KEY, algorithm=settings.ALGORITHM)))

    def test_hash_token_is_deterministic_sha256(self):
        digest = hash_token("sample-refresh-token")
        self.assertEqual(len(digest), 64)
        self.assertEqual(digest, hash_token("sample-refresh-token"))
        self.assertNotEqual(digest, hash_token("other-token"))

    def test_rate_limiter_enforces_limit_and_isolates_keys(self):
        self.assertIsNone(limiter.check("login:1.1.1.1", 2, 60))
        self.assertIsNone(limiter.check("login:1.1.1.1", 2, 60))
        retry_after = limiter.check("login:1.1.1.1", 2, 60)
        self.assertIsNotNone(retry_after)
        assert retry_after is not None
        self.assertGreaterEqual(retry_after, 1)
        self.assertIsNone(limiter.check("login:2.2.2.2", 2, 60))
        self.assertIsNone(limiter.check("upload:1.1.1.1", 2, 60))

    async def test_refresh_rotation_and_reuse_detection(self):
        user = User(id=uuid4(), email="a@example.org", first_name="A", last_name="B",
                    hashed_password="x", role=UserRole.CANDIDATE, is_active=True)
        old_token = create_refresh_token({"sub": str(user.id), "role": user.role})
        family_id = uuid4()
        active_session = RefreshSession(
            id=uuid4(),
            user_id=user.id,
            family_id=family_id,
            token_hash=hash_token(old_token),
            expires_at=datetime.now(UTC) + timedelta(days=7),
            revoked_at=None,
        )
        db = AsyncMock()
        db.add = MagicMock()
        db.scalar.return_value = active_session
        db.get.return_value = user

        access, rotated = await rotate_session(db, old_token)
        self.assertIsNotNone(decode_token(access))
        self.assertNotEqual(rotated, old_token)
        self.assertIsNotNone(active_session.revoked_at)
        db.add.assert_called_once()

        # Replaying the revoked token must revoke the whole family and raise 401.
        db.execute.reset_mock()
        with self.assertRaises(UnauthorizedException):
            await rotate_session(db, old_token)
        db.execute.assert_awaited_once()
        db.commit.assert_awaited()

    async def test_login_endpoint_rate_limits_with_retry_after(self):
        db = AsyncMock()
        result = AsyncMock()
        result.scalar_one_or_none = lambda: None
        db.execute.return_value = result

        async def mock_db():
            return db

        app.dependency_overrides[get_db] = mock_db
        self.addCleanup(app.dependency_overrides.clear)
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            with patch.object(settings, "RATE_LIMIT_ENABLED", True):
                for _ in range(10):
                    res = await client.post("/api/auth/login", data={"username": "x@example.org", "password": "pw"})
                    self.assertEqual(res.status_code, 401)
                blocked = await client.post(
                    "/api/auth/login", data={"username": "x@example.org", "password": "pw"}
                )
                self.assertEqual(blocked.status_code, 429)
                self.assertIn("retry-after", blocked.headers)

    async def test_refresh_without_cookie_returns_401(self):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.post("/api/auth/refresh")
            self.assertEqual(res.status_code, 401)
