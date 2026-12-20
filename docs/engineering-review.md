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

## Remaining decisions before a public deployment

1. **Account lifecycle.** Audit existing admin and former demo accounts, rotate any shared signing key and test both real OAuth providers. The SPA still keeps its access token in local storage. Define revocation and renewal behavior before adding persistent sessions.
2. **Document operations.** File size and signature checks do not scan a PDF for malicious content. Add quarantine, scanning, retention and cleanup for abandoned files before handling real applicant documents. Move to shared private storage if the API runs on multiple hosts.
3. **Employer scale.** The employer dashboard currently requests 50 postings. Add server-side totals and navigation before employers exceed that limit. Measure query plans with realistic data before adding full-text search infrastructure.
4. **Product commitments.** Review the existing terms and privacy text against actual deployment practices. The dashboard reflects updates after a refresh. Application withdrawal and email notifications are outside the current workflow.

## Design references

The [OWASP OAuth guidance](https://cheatsheetseries.owasp.org/cheatsheets/OAuth2_Cheat_Sheet.html) informed the browser-bound state check. The [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) informed the separation of storage, validation and authorized retrieval.
