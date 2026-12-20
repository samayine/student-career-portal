import asyncio
import os
import tempfile
import unittest
from pathlib import Path
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from uuid import uuid4

from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.config import settings
from app.database import get_db
from app.main import app
from app.models.job import Company, Job, JobStatus
from app.models.user import StudentProfile, User, UserRole
from app.utils.security import create_access_token

DATABASE = os.getenv("TEST_DATABASE_URL")


@unittest.skipUnless(DATABASE, "Set TEST_DATABASE_URL to a migrated PostgreSQL test database")
class HiringTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        engine = create_async_engine(DATABASE)
        self.addAsyncCleanup(engine.dispose)
        self.sessions = sessions = async_sessionmaker(engine, expire_on_commit=False)

        async def test_db():
            async with sessions() as db:
                yield db

        app.dependency_overrides[get_db] = test_db
        self.addCleanup(app.dependency_overrides.clear)
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(settings, "UPLOAD_DIR", directory))
        self.client = AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/")
        self.addAsyncCleanup(self.client.aclose)
        self.key = uuid4().hex
        async with sessions() as db:
            users = [
                User(email=f"{uuid4()}@example.org", first_name="T", last_name="User",
                     hashed_password="unused", role=role)
                for role in [UserRole.STUDENT, UserRole.STUDENT, UserRole.EMPLOYER, UserRole.EMPLOYER]
            ]
            db.add_all(users)
            await db.flush()
            ids = [user.id for user in users]
            self.student_id = ids[0]
            self.student, self.peer, self.owner, self.other = [
                {"Authorization": "Bearer " + create_access_token({"sub": str(uid)})} for uid in ids
            ]
            company = Company(name=self.key, owner_id=ids[2])
            db.add(company)
            await db.flush()
            jobs = [
                Job(company_id=company.id, posted_by=company.owner_id, title=title,
                    description="A sample posting", status=status, deadline=deadline, salary_max=salary)
                for title, status, deadline, salary in [
                    ("Developer", JobStatus.ACTIVE, None, 500),
                    ("Designer", JobStatus.ACTIVE, None, 900),
                    ("Closed", JobStatus.CLOSED, None, None),
                    ("Draft", JobStatus.DRAFT, None, None),
                    ("Expired", JobStatus.ACTIVE, datetime.now(timezone.utc) - timedelta(days=1), None),
                ]
            ]
            db.add_all(jobs)
            await db.commit()
            self.job, self.second, self.closed, self.draft, self.expired = [j.id for j in jobs]

        async def cleanup():
            async with sessions.begin() as db:
                await db.execute(delete(User).where(User.id.in_(ids)))

        self.addAsyncCleanup(cleanup)

    async def test_concurrent_applications_and_status_permissions(self):
        path = f"jobs/{self.job}/apply"
        results = await asyncio.gather(*[
            self.client.post(path, headers=self.student, json={}) for _ in range(2)
        ])
        self.assertEqual(sorted(r.status_code for r in results), [201, 409])
        history = (await self.client.get("me/applications", headers=self.student)).json()
        self.assertEqual(len(history), 1)
        self.assertEqual(history[0]["job"]["application_count"], 1)
        status = f"applications/{history[0]['id']}/status"
        for headers, expected in [(self.other, 403), (self.student, 403), (self.owner, 200)]:
            result = await self.client.patch(status, json={"status": "shortlisted"}, headers=headers)
            self.assertEqual(result.status_code, expected)

    async def test_unavailable_jobs_and_owner_filter(self):
        for job, expected in [(self.expired, 400), (self.closed, 400), (self.draft, 404)]:
            response = await self.client.post(f"jobs/{job}/apply", headers=self.student, json={})
            self.assertEqual(response.status_code, expected)
        self.assertEqual((await self.client.get("jobs?posted_by_me=true")).status_code, 401)
        self.assertEqual((await self.client.get(f"jobs/{self.draft}")).status_code, 404)
        mine = await self.client.get("jobs?posted_by_me=true", headers=self.owner)
        self.assertEqual(len(mine.json()), 5)

    async def test_search_and_bookmarks(self):
        path = f"jobs?keyword={self.key}&sort=salary&limit=1"
        first = await self.client.get(path)
        self.assertEqual(first.headers["X-Total-Count"], "2")
        self.assertEqual(first.json()[0]["id"], str(self.second))
        second = await self.client.get(path + "&skip=1")
        self.assertEqual(second.json()[0]["id"], str(self.job))
        for _ in range(2):
            saved = await self.client.post(f"jobs/{self.job}/save", headers=self.student)
            self.assertEqual(saved.status_code, 204)
        detail = await self.client.get(f"jobs/{self.job}", headers=self.student)
        self.assertTrue(detail.json()["is_saved"])
        self.assertFalse(detail.json()["has_applied"])

    async def test_logos_are_public_but_cannot_serve_resumes(self):
        logo = b"\x89PNG\r\n\x1a\n"
        result = await self.client.post(
            "upload", headers=self.owner, files={"file": ("example.png", logo, "image/png")}
        )
        path = result.json()["url"].replace("/uploads/", "logos/")
        self.assertEqual((await self.client.get(path)).content, logo)
        self.assertEqual((await self.client.get(f"logos/{uuid4()}.pdf")).status_code, 404)

    async def test_private_resumes(self):
        async def upload(content):
            return await self.client.post("upload", headers=self.student,
                                          files={"file": ("test.pdf", content, "application/pdf")})

        self.assertEqual((await upload(b"invalid")).status_code, 400)
        with patch.object(settings, "MAX_UPLOAD_SIZE_MB", 0):
            self.assertEqual((await upload(b"%PDF-1.7")).status_code, 413)
        pdf = b"%PDF-1.7\n%%EOF"
        url = (await upload(pdf)).json()["url"]
        self.assertEqual((await self.client.get(f"http://test{url}")).status_code, 404)
        path = "resumes/" + url.split("/")[-1]
        for headers in [self.peer, self.owner]:
            self.assertEqual((await self.client.get(path, headers=headers)).status_code, 404)
        for headers, expected in [(self.peer, 400), (self.student, 200)]:
            result = await self.client.patch("users/me/profile", headers=headers, json={"default_resume_url": url})
            self.assertEqual(result.status_code, expected)
        for headers, expected in [(self.peer, 400), (self.student, 201)]:
            result = await self.client.post(f"jobs/{self.job}/apply", headers=headers, json={"resume_url": url})
            self.assertEqual(result.status_code, expected)
        self.assertEqual((await self.client.get(path, headers=self.other)).status_code, 404)
        for headers in [self.student, self.owner]:
            self.assertEqual((await self.client.get(path, headers=headers)).content, pdf)

    async def test_employer_can_close_and_republish_a_job(self):
        for status in ["closed", "active"]:
            result = await self.client.put(
                f"jobs/{self.job}", headers=self.owner, json={"status": status}
            )
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json()["status"], status)
            self.assertEqual(result.json()["company"]["name"], self.key)
            self.assertEqual(result.json()["application_count"], 0)

    async def test_legacy_resume_link_remains_private(self):
        name = f"{uuid4()}.pdf"
        pdf = b"%PDF-1.7\n%%EOF"
        Path(settings.UPLOAD_DIR, name).write_bytes(pdf)
        url = f"/uploads/{name}"
        async with self.sessions.begin() as db:
            db.add(StudentProfile(user_id=self.student_id, default_resume_url=url))
        for headers, expected in [(self.peer, 404), (self.owner, 404), (self.student, 200)]:
            result = await self.client.get(f"resumes/{name}", headers=headers)
            self.assertEqual(result.status_code, expected)
