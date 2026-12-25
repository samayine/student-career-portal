import asyncio
import os
import tempfile
import unittest
from datetime import UTC, datetime, timedelta
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, update
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.config import settings
from app.database import get_db
from app.main import app
from app.models.job import Company, Job, JobApplication, JobStatus
from app.models.user import CandidateProfile, User, UserRole
from app.utils.security import create_access_token

DATABASE = os.getenv("TEST_DATABASE_URL")


@unittest.skipUnless(DATABASE, "Set TEST_DATABASE_URL to a migrated PostgreSQL test database")
class HiringTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        assert DATABASE is not None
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
                for role in [UserRole.CANDIDATE, UserRole.CANDIDATE, UserRole.EMPLOYER, UserRole.EMPLOYER]
            ]
            db.add_all(users)
            await db.flush()
            ids = [user.id for user in users]
            self.candidate_id = ids[0]
            self.candidate, self.peer, self.owner, self.other = [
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
                    ("Expired", JobStatus.ACTIVE, datetime.now(UTC) - timedelta(days=1), None),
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
            self.client.post(path, headers=self.candidate, json={}) for _ in range(2)
        ])
        self.assertEqual(sorted(r.status_code for r in results), [201, 409])
        history = (await self.client.get("me/applications", headers=self.candidate)).json()
        self.assertEqual(len(history), 1)
        self.assertEqual(history[0]["job"]["application_count"], 1)
        status = f"applications/{history[0]['id']}/status"
        for headers, expected in [(self.other, 403), (self.candidate, 403), (self.owner, 200)]:
            result = await self.client.patch(status, json={"status": "shortlisted"}, headers=headers)
            self.assertEqual(result.status_code, expected)

    async def test_unavailable_jobs_and_owner_filter(self):
        for job, expected in [(self.expired, 400), (self.closed, 400), (self.draft, 404)]:
            response = await self.client.post(f"jobs/{job}/apply", headers=self.candidate, json={})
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
            saved = await self.client.post(f"jobs/{self.job}/save", headers=self.candidate)
            self.assertEqual(saved.status_code, 204)
        detail = await self.client.get(f"jobs/{self.job}", headers=self.candidate)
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
            return await self.client.post("upload", headers=self.candidate,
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
        for headers, expected in [(self.peer, 400), (self.candidate, 200)]:
            result = await self.client.patch("users/me/profile", headers=headers, json={"default_resume_url": url})
            self.assertEqual(result.status_code, expected)
        for headers, expected in [(self.peer, 400), (self.candidate, 201)]:
            result = await self.client.post(f"jobs/{self.job}/apply", headers=headers, json={"resume_url": url})
            self.assertEqual(result.status_code, expected)
        self.assertEqual((await self.client.get(path, headers=self.other)).status_code, 404)
        for headers in [self.candidate, self.owner]:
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
            db.add(CandidateProfile(user_id=self.candidate_id, default_resume_url=url))
        for headers, expected in [(self.peer, 404), (self.owner, 404), (self.candidate, 200)]:
            result = await self.client.get(f"resumes/{name}", headers=headers)
            self.assertEqual(result.status_code, expected)

    async def test_summary_counts_all_owned_postings_independent_of_page(self):
        async with self.sessions.begin() as db:
            first = await db.get(Job, self.job)
            assert first is not None
            db.add_all([
                Job(company_id=first.company_id, posted_by=first.posted_by,
                    title=f"Engineer {i}", description="Another opening")
                for i in range(51)
            ])
        await self.client.post(f"jobs/{self.job}/apply", headers=self.candidate, json={})
        await self.client.post(f"jobs/{self.second}/apply", headers=self.candidate, json={})
        async with self.sessions.begin() as db:
            await db.execute(
                update(JobApplication).where(JobApplication.job_id == self.second)
                .values(applied_at=datetime.now(UTC) - timedelta(days=8))
            )

        summary = (await self.client.get("me/hiring-summary", headers=self.owner)).json()
        self.assertEqual(summary["postings"], 56)
        self.assertEqual(summary["open_postings"], 53)
        self.assertEqual(summary["last_seven_days"], 1)
        self.assertEqual(summary["stages"]["applied"], 2)
        self.assertEqual(summary["stages"]["shortlisted"], 0)
        for state, count in [("open", 53), ("closed", 1), ("expired", 1), ("draft", 1)]:
            result = await self.client.get(
                f"jobs?posted_by_me=true&limit=1&posting_state={state}", headers=self.owner
            )
            self.assertEqual(result.headers["X-Total-Count"], str(count))
        other = (await self.client.get("me/hiring-summary", headers=self.other)).json()
        self.assertEqual(other["postings"], 0)
        self.assertEqual(sum(other["stages"].values()), 0)
        self.assertEqual((await self.client.get("me/hiring-summary", headers=self.candidate)).status_code, 403)

    async def test_pipeline_filters_pagination_and_conflict(self):
        async with self.sessions.begin() as db:
            candidate = await db.get(User, self.candidate_id)
            assert candidate is not None
            candidate.first_name = "Ada"
            candidate.last_name = "Lovelace"
            email = candidate.email
        for headers in [self.candidate, self.peer]:
            await self.client.post(f"jobs/{self.job}/apply", headers=headers, json={})
        path = f"jobs/{self.job}/pipeline"
        for headers in [self.candidate, self.other]:
            self.assertEqual((await self.client.get(path, headers=headers)).status_code, 403)
        first = (await self.client.get(path + "?sort=name&limit=1", headers=self.owner)).json()
        self.assertEqual(first["total"], 2)
        self.assertEqual(len(first["items"]), 1)
        self.assertEqual(first["items"][0]["candidate"]["first_name"], "Ada")
        second = (await self.client.get(path + "?sort=name&limit=1&skip=1", headers=self.owner)).json()
        self.assertNotEqual(first["items"][0]["id"], second["items"][0]["id"])

        url = f"applications/{first['items'][0]['id']}/status"
        change = {"status": "shortlisted", "expected_status": "applied"}
        self.assertEqual((await self.client.patch(url, headers=self.owner, json=change)).status_code, 200)
        stale = await self.client.patch(url, headers=self.owner, json=change | {"status": "rejected"})
        self.assertEqual(stale.status_code, 409)
        for query in ["ada LOVE", email.upper()]:
            response = await self.client.get(path, headers=self.owner, params={"q": query, "stage": "applied"})
            self.assertEqual(response.json()["total"], 0)
            self.assertEqual(response.json()["stages"]["shortlisted"], 1)
        page = (await self.client.get(path + "?stage=shortlisted", headers=self.owner)).json()
        self.assertEqual(page["total"], 1)
        self.assertEqual(page["stages"]["applied"], 1)
        self.assertEqual(page["items"][0]["candidate"]["email"], email)

    async def test_edit_validates_partial_updates_and_preserves_ownership(self):
        path = f"jobs/{self.job}"
        for headers in [self.candidate, self.other]:
            denied = await self.client.put(path, headers=headers, json={"title": "New title"})
            self.assertEqual(denied.status_code, 403)
        for data, expected in [
            ({"salary_min": 501}, 400), ({"title": None}, 422), ({"description": "short"}, 422),
            ({"company_id": str(uuid4())}, 422), ({"deadline": "2020-01-01T01:00:00Z"}, 400),
            ({"salary_min": 500, "salary_max": None, "title": "Updated title"}, 200),
        ]:
            result = await self.client.put(path, headers=self.owner, json=data)
            self.assertEqual(result.status_code, expected, data)
        edited = (await self.client.get(path, headers=self.owner)).json()
        self.assertEqual(edited["title"], "Updated title")
        self.assertIsNone(edited["salary_max"])
        expired = f"jobs/{self.expired}"
        result = await self.client.put(expired, headers=self.owner, json={"status": "active"})
        self.assertEqual(result.status_code, 400)
        result = await self.client.put(expired, headers=self.owner, json={"deadline": None})
        self.assertEqual(result.status_code, 200)

    async def test_publish_new_posting_and_clear_deadline(self):
        company = (await self.client.get("companies/me", headers=self.owner)).json()
        payload = {
            "company_id": company["id"], "title": "Software engineer", "description": "Build a job portal.",
            "salary_min": 100, "salary_max": 500, "deadline": (datetime.now(UTC) + timedelta(days=2)).isoformat(),
        }
        invalid = await self.client.post("jobs", headers=self.owner, json=payload | {"salary_min": 700})
        self.assertEqual(invalid.status_code, 400)
        created = await self.client.post("jobs", headers=self.owner, json=payload)
        self.assertEqual(created.status_code, 201)
        job = created.json()
        self.assertEqual(job["status"], "active")
        self.assertEqual(job["application_count"], 0)
        updated = await self.client.put(f"jobs/{job['id']}", headers=self.owner, json={"deadline": None})
        self.assertIsNone(updated.json()["deadline"])

    async def test_timeline_keeps_changes_and_rejects_stale_withdrawal(self):
        result = await self.client.post(f"jobs/{self.job}/apply", headers=self.candidate, json={})
        path = f"applications/{result.json()['id']}"
        for stage in ["reviewed", "reviewed", "shortlisted", "reviewed"]:
            update_result = await self.client.patch(path + "/status", headers=self.owner, json={"status": stage})
            self.assertEqual(update_result.status_code, 200)
        for headers, expected in [(self.owner, 403), (self.peer, 404), (self.candidate, 409)]:
            response = await self.client.post(
                path + "/withdraw", headers=headers, json={"expected_status": "applied"}
            )
            self.assertEqual(response.status_code, expected)
        denied = await self.client.patch(path + "/status", headers=self.owner, json={"status": "withdrawn"})
        self.assertEqual(denied.status_code, 403)
        self.assertEqual((await self.client.get("me/applications", headers=self.peer)).json(), [])
        history = (await self.client.get("me/applications", headers=self.candidate)).json()[0]
        self.assertTrue(history["can_withdraw"])
        changes = history["changes"]
        self.assertEqual([c["status"] for c in changes], ["reviewed", "shortlisted", "reviewed"])
        self.assertEqual(changes[-1]["changed_at"], history["updated_at"])
        for decision in ["rejected", "accepted"]:
            await self.client.patch(path + "/status", headers=self.owner, json={"status": decision})
            response = await self.client.post(
                path + "/withdraw", headers=self.candidate, json={"expected_status": decision}
            )
            self.assertEqual(response.status_code, 409)
            history = (await self.client.get("me/applications", headers=self.candidate)).json()[0]
            self.assertFalse(history["can_withdraw"])

    async def test_withdrawal_removes_employer_access_and_preserves_candidate_history(self):
        pdf = b"%PDF-1.7\n%%EOF"
        upload = await self.client.post(
            "upload", headers=self.candidate, files={"file": ("test.pdf", pdf, "application/pdf")}
        )
        url = upload.json()["url"]
        resume = "resumes/" + url.split("/")[-1]
        job = f"jobs/{self.job}"
        submitted = await self.client.post(job + "/apply", headers=self.candidate, json={"resume_url": url})
        path = f"applications/{submitted.json()['id']}"
        self.assertEqual((await self.client.get(resume, headers=self.owner)).content, pdf)
        for expected in [200, 409]:
            result = await self.client.post(path + "/withdraw", headers=self.candidate, json={"expected_status": "applied"})
            self.assertEqual(result.status_code, expected)
        self.assertEqual((await self.client.get(resume, headers=self.owner)).status_code, 404)
        self.assertEqual((await self.client.get(resume, headers=self.candidate)).content, pdf)
        self.assertEqual((await self.client.get(job + "/applications", headers=self.owner)).json(), [])
        self.assertEqual((await self.client.get(job + "/pipeline", headers=self.owner)).json()["total"], 0)
        summary = (await self.client.get("me/hiring-summary", headers=self.owner)).json()
        self.assertEqual(sum(summary["stages"].values()), 0)
        self.assertEqual(summary["last_seven_days"], 0)
        detail = (await self.client.get(job, headers=self.candidate)).json()
        self.assertTrue(detail["has_applied"])
        self.assertEqual(detail["application_status"], "withdrawn")
        self.assertEqual(detail["application_count"], 0)
        self.assertIsNone((await self.client.get(job)).json()["application_status"])
        retry = await self.client.post(job + "/apply", headers=self.candidate, json={})
        self.assertEqual(retry.status_code, 409)
        restore = await self.client.patch(path + "/status", headers=self.owner, json={"status": "accepted"})
        self.assertEqual(restore.status_code, 409)
        history = (await self.client.get("me/applications", headers=self.candidate)).json()[0]
        self.assertEqual(history["status"], "withdrawn")
        self.assertFalse(history["can_withdraw"])
        self.assertEqual([c["status"] for c in history["changes"]], ["withdrawn"])

    async def test_concurrent_decision_and_withdrawal_only_record_one_change(self):
        submitted = await self.client.post(f"jobs/{self.job}/apply", headers=self.candidate, json={})
        path = f"applications/{submitted.json()['id']}"
        expected = {"expected_status": "applied"}
        results = await asyncio.gather(
            self.client.post(path + "/withdraw", headers=self.candidate, json=expected),
            self.client.patch(path + "/status", headers=self.owner, json=expected | {"status": "accepted"}),
        )
        self.assertEqual(sorted(result.status_code for result in results), [200, 409])
        history = (await self.client.get("me/applications", headers=self.candidate)).json()[0]
        self.assertIn(history["status"], ("accepted", "withdrawn"))
        self.assertEqual([c["status"] for c in history["changes"]], [history["status"]])

    async def test_clearing_default_resume_keeps_submitted_document(self):
        pdf = b"%PDF-1.7\n%%EOF"
        upload = await self.client.post(
            "upload", headers=self.candidate, files={"file": ("test.pdf", pdf, "application/pdf")}
        )
        url = upload.json()["url"]
        profile = "users/me/profile"
        await self.client.patch(profile, headers=self.candidate, json={"default_resume_url": url, "skills": "SQL"})
        await self.client.post(f"jobs/{self.job}/apply", headers=self.candidate, json={"resume_url": url})
        updated = await self.client.patch(profile, headers=self.candidate, json={"default_resume_url": None})
        self.assertIsNone(updated.json()["default_resume_url"])
        self.assertEqual(updated.json()["skills"], "SQL")
        history = (await self.client.get("me/applications", headers=self.candidate)).json()
        self.assertEqual(history[0]["resume_url"], url)
        resume = await self.client.get("resumes/" + url.split("/")[-1], headers=self.owner)
        self.assertEqual(resume.content, pdf)
