# Ascent

Ascent is a job portal for students and employers. A student can find an internship, save it, submit a résumé and track the hiring decision. The employer reviews the same application, changes its status and closes the posting when hiring ends.

![Ascent job search with three openings from the demo database](docs/ascent.png)

## Try the hiring workflow

Start the API and web app below, then open [Ascent](http://localhost:5173). The seed script creates demo accounts with the shared password `password123`. Use them only in a local development database.

1. Sign in as `student@example.com`. Filter for internships, open **Data Science Intern**, save it and apply with a sample PDF.
2. In a private window, sign in as `employer1@example.com`. Open that job from the dashboard, download the submitted résumé and shortlist the candidate.
3. Select **Refresh** on the student dashboard and expand the application to see when it was shortlisted. The other employer, `employer2@example.com`, can manage only their own listings.

## Student workspace

**My job search** groups applications by progress, decisions and withdrawals. Expand a role to see the recorded timeline, review your cover letter and download the résumé you submitted. The profile checklist tracks your bio, education, skills and default résumé. Changing that PDF affects future applications only.

You can withdraw while an application is applied, reviewed or shortlisted. Confirming removes it from the employer’s candidate list and keeps it in your history. Withdrawal is permanent for that posting, so use a separate test application when trying this in the demo.

[Application tracker](docs/student-tracker.png) · [Mobile timeline](docs/student-mobile.png) · [Browser test fixtures](frontend/tests/student.spec.ts)

## Employer workspace

The hiring overview counts applications across all your postings. It shows which roles are still open, how many applications arrived in the last seven days, and which submissions are awaiting review. Use the posting filters to find a role, then open it to search by candidate name or email. Select a name to read the cover letter and download the résumé.

The five stage filters show how many applicants match your search at each stage. Changing a stage updates the counts and the student's status. Use **Edit posting** to change a role, or **Close posting** to stop new applications while keeping existing candidates available for review.

[Desktop overview](docs/hiring-overview.png) · [Candidate pipeline](docs/candidate-pipeline.png) · [Mobile review](docs/candidate-mobile.png) · [Browser test fixtures](frontend/tests/employer.spec.ts)

## Local setup

Use Python 3.12, [uv](https://docs.astral.sh/uv/), PostgreSQL 16, Node.js 22.12+ and npm. Run each block from the repository root in a separate terminal.

### API

Create a PostgreSQL database named `career_portal`. Set `DATABASE_URL` to its asyncpg connection URL in `backend/.env`. Copy the example only on first setup.

```bash
cd backend
uv sync --locked
cp -n .env.example .env
uv run python -c "import secrets; print(secrets.token_urlsafe(48))"
# Paste the generated value into SECRET_KEY in .env and configure DATABASE_URL.
uv run alembic upgrade head
uv run python seed.py
uv run uvicorn app.main:app --reload --port 8000
```

[API docs](http://localhost:8000/docs) · [Health check](http://localhost:8000/api/health) · [Configuration and migration notes](backend/README.md)

### Web app

```bash
cd frontend
npm ci
npm run dev
```

The default API base is `http://localhost:8000/api`. Override it with `VITE_API_URL` in `frontend/.env.local`. Use the same hostname for both servers during development.

## Engineering decisions

| Concern | Implementation |
| --- | --- |
| Concurrent applications | A PostgreSQL unique constraint and a conflict-aware insert guarantee one application per student and job. |
| Résumé access | The API checks ownership or a matching application before serving a download. Public company logos use a separate endpoint. |
| Search | PostgreSQL sorts before pagination. The URL stores filters, page and sort order. The response includes the full result count. |
| Frontend structure | React Router handles navigation. Shared components under `features/jobs` handle job cards, search, presentation and the application dialog. |
| Verification | FastAPI tests use an isolated PostgreSQL database. Playwright checks desktop and mobile workflows with controlled API responses. |

Read the [engineering review](docs/engineering-review.md) for the original findings, tradeoffs and follow-up work. See [API checks](backend/README.md#tests) and [web checks](frontend/README.md#checks) to reproduce CI locally.
