# Ascent API

Run commands from `backend/` after [local setup](../README.md#local-setup). The FastAPI entry point is `app.main:app`.

## Configuration

- Use a unique, persistent `SECRET_KEY`. A blank or placeholder key produces an ephemeral key per process. Restarting that process ends existing sessions and multiple workers will not share keys.
- `CORS_ORIGINS` takes comma-separated origins. `FRONTEND_URL` and `BACKEND_URL` are origins without trailing slashes.
- Email and password work without OAuth. To enable Google or GitHub, set both provider credentials in [the environment file](.env.example). Register the corresponding callback URL ending in `/api/auth/oauth/google/callback` or `/api/auth/oauth/github/callback`. Use same-site frontend and API hosts for the temporary HTTP-only cookies. Use HTTPS outside local development.
- `UPLOAD_DIR` must be persistent and private. Do not expose it through a static server or proxy. The default upload limit is 10 MiB. Set a request size limit at the proxy as well.

## Upgrading existing data

Run `uv run alembic upgrade head` before accepting applications. Revision `a32b5468d9ce` stops if duplicates exist. Identify affected records with this query.

```sql
SELECT job_id, candidate_id, count(*)
FROM job_applications
GROUP BY job_id, candidate_id
HAVING count(*) > 1;
```

Review each group and preserve the intended status, submission and résumé before retrying. The migration never chooses a record to discard.

Revision `b71d6c029ea4` adds the withdrawn status and an application history table. Stop older API workers before upgrading so all status writes use the new history logic. Existing submissions keep their original dates. Earlier decisions appear with an unknown transition date. Back up the database before downgrading. Downgrade drops change history and stops if withdrawals exist.

Revision `c8e4a1f29b03` renames the `STUDENT` enum value to `CANDIDATE`, the `student_profiles` table to `candidate_profiles`, `job_applications.student_id` to `candidate_id`, and its matching index and unique constraint. Run this migration during maintenance so running API workers stay in sync with the renamed role and column.

The old `/uploads/...` values are storage references. Clients use `GET /api/resumes/{filename}` with a bearer token for PDFs and `GET /api/logos/{filename}` for logos. Legacy UUID-named PDFs remain accessible through existing profile or application references. Unlinked legacy files require a fresh upload. Keep the original directory when deploying the upgrade.

## Tests

Use a dedicated PostgreSQL database, separate from development data. Replace the example credentials with your local ones.

```bash
createdb ascent_test
export TEST_DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:5432/ascent_test
DATABASE_URL="$TEST_DATABASE_URL" uv run alembic upgrade head
DATABASE_URL="$TEST_DATABASE_URL" uv run alembic check
uv run python -m unittest discover -s tests -v
```

Without `TEST_DATABASE_URL`, the PostgreSQL tests skip. The auth tests use a substituted database session and simulated provider responses.
