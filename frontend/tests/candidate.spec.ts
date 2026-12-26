import { expect, test } from "@playwright/test"

const candidate = { id: "candidate", role: "candidate", first_name: "Maya", last_name: "Chen" }
const resume = "/uploads/00000000-0000-4000-8000-000000000000.pdf"
const profile = { bio: "I design accessible interfaces.", education: "Computer science", skills: "", default_resume_url: resume }
const applications = [
  ["Product design intern", "Northstar Labs", "shortlisted"],
  ["Frontend engineer", "Studio Atlas", "reviewed"],
  ["Research assistant", "Bright Field", "applied"],
  ["UX engineering intern", "Orchid Systems", "accepted"],
  ["Design technologist", "Cloudline", "rejected"],
].map(([title, company, status], i) => ({
  id: String(i), status, job_id: String(i), applied_at: "2026-12-10T11:00:00Z",
  can_withdraw: i < 3, resume_url: resume, cover_letter: "I design accessible web apps.",
  job: { id: String(i), title, company: { name: company }, status: "active", job_type: "internship", is_remote: true },
  changes: status === "applied" ? [] : [
    ...(i === 0 ? [{ status: "reviewed", changed_at: "2026-12-12T13:00:00Z" }] : []),
    { status, changed_at: i === 3 ? null : "2026-12-15T12:00:00Z" },
  ],
}))
const saved = [
  { ...applications[0].job, id: "saved", title: "Mobile designer", deadline: "2030-01-16T10:00:00Z" },
  { ...applications[1].job, id: "second", title: "Data analyst", deadline: "2030-01-10T10:00:00Z" },
]

test.beforeEach(async ({ page }) => {
  await page.route("/api/auth/refresh", route => route.fulfill({ json: { access_token: "test-session", token_type: "bearer" } }))
  await page.route("/api/auth/me", route => route.fulfill({ json: candidate }))
  await page.route("/api/users/me/profile", route => route.fulfill({ json: { ...candidate, profile } }))
  await page.route("/api/me/saved-jobs", route => route.fulfill({ json: saved }))
  await page.route("/api/me/applications", route => route.fulfill({ json: applications }))
})

test("track a submission, inspect documents and filter decisions", async ({ page }) => {
  await page.route("/api/jobs/0", route => route.fulfill({ json: { ...applications[0].job, has_applied: true } }))
  await page.setViewportSize({ width: 1280, height: 1000 })
  await page.route("/api/me/saved-jobs", route => route.fulfill({
    json: [...saved, { ...applications[0].job, deadline: "2030-01-01T10:00:00Z" }],
  }))
  await page.goto("/jobs/0")
  await page.getByRole("link", { name: /Track application/ }).click()
  await expect(page.getByText("Application submitted")).toBeVisible()
  await expect(page.getByText("3 of 4")).toBeVisible()
  await expect(page.getByRole("link", { name: /Data analyst/ })).toBeVisible()
  await expect(page.getByRole("link", { name: /Product design intern/ })).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath("tracker.png") })
  await page.getByText("Cover letter").click()
  await expect(page.getByText(applications[0].cover_letter)).toBeVisible()
  await page.getByRole("link", { name: "View job" }).click()
  await page.getByRole("link", { name: "Back to dashboard" }).click()
  await expect(page.getByText("Application submitted")).toBeVisible()
  await page.getByRole("button", { name: "Decisions 2" }).click()
  await page.reload()
  await page.getByRole("button", { name: /UX engineering/ }).click()
  await expect(page.getByText("Date unavailable")).toBeVisible()
  await expect(page.getByRole("button", { name: "Withdraw application" })).toHaveCount(0)
})

test("mobile withdrawal requires confirmation and keeps the timeline", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const rows = structuredClone(applications)
  await page.route("/api/me/applications", route => route.fulfill({ json: rows }))
  let requests = 0
  await page.route("/api/applications/0/withdraw", route => {
    requests++
    expect(route.request().method()).toBe("POST")
    expect(route.request().postDataJSON()).toEqual({ expected_status: "shortlisted" })
    rows[0].status = "withdrawn"
    rows[0].can_withdraw = false
    rows[0].changes.push({ status: "withdrawn", changed_at: "2026-12-16T11:00:00Z" })
    return route.fulfill({ json: rows[0] })
  })
  await page.goto("/dashboard?filter=active&job=0")
  const button = page.getByRole("button", { name: "Withdraw application" })
  await expect(button).toBeVisible()
  await page.screenshot({ fullPage: true, path: test.info().outputPath("tracker-mobile.png") })
  expect(await page.locator("body").evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(375)
  await button.click()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  expect(requests).toBe(0)
  await button.click()
  await page.getByRole("button", { name: "Confirm withdrawal" }).click()
  await expect(page.getByText(/You withdrew/)).toBeVisible()
  await expect(page.getByRole("listitem").filter({ hasText: "Withdrawn" })).toBeVisible()
  await expect(button).toHaveCount(0)
  expect(requests).toBe(1)
})

test("a concurrent decision refreshes the timeline without a false success", async ({ page }) => {
  let changed = false
  await page.route("/api/me/applications", route => route.fulfill({ json: changed
    ? [{ ...applications[0], status: "accepted", can_withdraw: false, changes: [{ status: "accepted", changed_at: null }] }]
    : applications }))
  await page.route("/api/applications/0/withdraw", route => {
    changed = true
    return route.fulfill({ status: 409, json: {} })
  })
  await page.goto("/dashboard?job=0")
  await page.getByRole("button", { name: "Withdraw application" }).click()
  await page.getByRole("button", { name: "Confirm withdrawal" }).click()
  await expect(page.getByText(/This application changed/)).toBeVisible()
  await expect(page.getByRole("listitem").filter({ hasText: "Accepted" })).toBeVisible()
  await expect(page.getByText(/You withdrew/)).toHaveCount(0)
})

test("edit profile and remove a saved job while application history is unavailable", async ({ page }) => {
  await page.route("/api/me/applications", route => route.fulfill({ status: 503, json: {} }))
  await page.route("/api/users/me/profile", route => {
    if (route.request().method() === "GET") return route.fulfill({ json: { ...candidate, profile } })
    const patch = route.request().postDataJSON()
    expect(patch).toEqual({ skills: "Figma, React" })
    return route.fulfill({ json: { ...profile, ...patch, updated_at: "2026-12-20" } })
  })
  await page.route("/api/jobs/saved/save", route => route.fulfill({ status: 204 }))
  await page.goto("/dashboard")
  await expect(page.getByText(/Could not load applications/)).toBeVisible()
  await page.getByRole("link", { name: "Edit profile" }).click()
  await page.getByLabel("Skills").fill(" Figma, React ")
  await page.getByRole("button", { name: "Save profile" }).click()
  await expect(page.getByText("Profile saved.")).toBeVisible()
  await expect(page.getByText("4 of 4")).toBeVisible()
  await page.getByRole("link", { name: /Saved jobs/ }).click()
  await page.getByRole("button", { name: "Save Mobile designer" }).click()
  await expect(page.getByRole("link", { name: "Saved jobs 1" })).toBeVisible()
})

test("replace and clear the default résumé without changing an existing submission", async ({ page }) => {
  const replacement = "/uploads/00000000-0000-4000-8000-000000000001.pdf"
  const changes: unknown[] = []
  await page.route("/api/upload", route => route.fulfill({ status: 201, json: { url: replacement } }))
  await page.route("/api/users/me/profile", route => {
    if (route.request().method() === "GET") return route.fulfill({ json: { ...candidate, profile } })
    const patch = route.request().postDataJSON()
    changes.push(patch)
    return route.fulfill({ json: { ...profile, ...patch, updated_at: String(changes.length) } })
  })
  await page.route("/api/resumes/*", route => route.fulfill({ contentType: "application/pdf", body: "%PDF-1.7" }))
  await page.goto("/dashboard?tab=profile")
  await page.getByLabel("Résumé PDF").setInputFiles({
    name: "new.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7"),
  })
  await page.getByRole("button", { name: "Save profile" }).click()
  await expect(page.getByText("Profile saved.")).toBeVisible()
  await page.getByLabel("Remove on save").check()
  await page.getByRole("button", { name: "Save profile" }).click()
  await expect(page.getByText("2 of 4")).toBeVisible()
  expect(changes).toEqual([{ default_resume_url: replacement }, { default_resume_url: null }])
  await page.getByRole("link", { name: "Applications", exact: true }).click()
  await page.getByRole("button", { name: /Product design intern/ }).click()
  const download = page.waitForRequest(req => req.url().endsWith(resume.replace("/uploads/", "/resumes/")))
  await page.getByRole("button", { name: "Download résumé" }).click()
  expect((await download).headers().authorization).toBe("Bearer test-session")
})
