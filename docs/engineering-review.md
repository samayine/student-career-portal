# Engineering review

The review started from `378e642`. The project already had a small, coherent stack. The highest-value changes were at the boundaries between roles, the database and the UI. Keeping the React client and FastAPI application together makes the full hiring flow easy to run locally.

| Priority | Original finding | Change and evidence |
| --- | --- | --- |
| Critical | Public signup accepted admin accounts. The OAuth callback accepted simulated identities and a caller-selected role. | Limit public roles, check provider state and verified email, reject inactive users and separate access tokens from refresh tokens. See [auth tests](../backend/tests/test_auth.py). |
| High | Static uploads exposed résumés, and applicants could supply arbitrary file references. | Separate public logos from authenticated PDFs. Check references before persistence and verify the posting owner on download. See [hiring tests](../backend/tests/test_hiring.py). |
| High | Simultaneous applications could both pass a pre-insert check. The server ignored deadlines. | Lock the job for shared reading during submission, check the deadline and use a database uniqueness constraint. Two concurrent submissions produce one creation and one conflict. |
| High | Anonymous requests could use the employer filter to include unpublished postings. | Require an authenticated employer or admin for that filter and scope results to that account. Guard draft detail and bookmark routes. |
| Medium | The browser sorted only the initial 20 jobs. The API loaded entire application collections just to count them. | Sort and paginate in SQL. Count applications with an indexed subquery. Preserve the search in the URL. See [browser tests](../frontend/tests/jobs.spec.ts). |
| Medium | Hardcoded placement claims and inactive buttons made the demo misleading. | Use live openings, enable save and copy-link actions, and provide a keyboard-accessible status selector. |

## Employer workspace

The original dashboard calculated its totals from at most 50 postings. The workspace now uses separate queries for the overview, posting list and candidate pipeline. The [PostgreSQL tests](../backend/tests/test_hiring.py) exercise 56 postings, including a draft, a closed job and an expired deadline.

- `GET /api/me/hiring-summary` counts every posting owned by the authenticated employer. Each application still visible to the employer belongs to one stage. Withdrawals are excluded from all counts, including recent submissions. A candidate who applies to two jobs counts twice. The seven-day measure uses the submission timestamp, independent of later decisions.
- `GET /api/jobs?posted_by_me=true` supports `posting_state`, search and pagination. An active posting with a past deadline appears as expired. Editing that deadline can reopen applications. A manually closed job requires explicit publication.
- `GET /api/jobs/{job_id}/pipeline` checks posting access before searching. Stage counts reflect the name or email search across all pages. The selected stage controls the result list and its total. The existing full-list endpoint remains available to older clients.
- The stage selector sends `expected_status` with each change. The API checks the current stage while holding the application row lock. A stale change returns HTTP 409 and the workspace reloads the latest results. Counts describe current stages, so they cannot measure historical conversion rates.

## Candidate workspace

- `GET /api/me/applications` returns the signed-in candidate’s applications, most recently updated first. The timeline starts with `applied_at`. Subsequent entries come from `application_changes` in insertion order. Changing a status back to an earlier stage adds an entry. Saving the same stage twice adds none. For pre-migration applications, only the submission time and current status are known.
- `POST /api/applications/{id}/withdraw` requires the candidate’s current `expected_status`. The API checks ownership and locks the same row used for employer decisions. It writes the transition and the new status in one transaction. A stale update returns HTTP 409. The [concurrency test](../backend/tests/test_hiring.py) submits a decision and a withdrawal together and verifies that only one succeeds.
- Candidates can withdraw from applied, reviewed or shortlisted. The unique candidate and job pair stays in place. Withdrawal removes that application from employer lists, counts and résumé authorization. Another submission sharing that PDF can still grant access. Previously downloaded copies remain outside the portal’s control.
- Candidate tabs, filters and the expanded job survive a reload. Applications, bookmarks and profile data load independently. Profile completion measures four optional fields and has no effect on eligibility. The tracker filters the full personal history in the browser. Revisit pagination if individual histories grow large.

## Remaining decisions before a public deployment

1. **Account lifecycle.** Audit existing admin and former demo accounts, rotate any shared signing key and test both real OAuth providers. The SPA still keeps its access token in local storage. Define revocation and renewal behavior before adding persistent sessions.
2. **Document operations.** File size and signature checks do not scan a PDF for malicious content. Add quarantine, scanning, retention and cleanup for abandoned files before handling real applicant documents. Move to shared private storage if the API runs on multiple hosts.
3. **Employer scale.** Measure query plans with realistic data before adding full-text search infrastructure. Redact candidate search terms from request logs before using real data.
4. **Product commitments.** Review the existing terms and privacy text against actual deployment practices. The dashboard reflects updates after a refresh. Email notifications are outside the current workflow.

## Design references

The [OWASP OAuth guidance](https://cheatsheetseries.owasp.org/cheatsheets/OAuth2_Cheat_Sheet.html) informed the browser-bound state check. The [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) informed the separation of storage, validation and authorized retrieval.
