import { expect, test } from "@playwright/test"

const company = { id: "company", name: "Northstar Labs" }
const posting = {
  id: "first", title: "Junior product designer", company, posted_by: "owner",
  job_type: "full_time", location: "Addis Ababa", is_remote: false,
  deadline: "2030-04-23T16:30:00Z", salary_min: 45000, salary_max: 75000,
  requirements: "Figma", description: "Design accessible experiences.",
  status: "active", application_count: 4,
}
const applicants = [
  ["Maya", "Chen", "applied"], ["Noah", "Bekele", "shortlisted"],
  ["Lina", "Mensah", "reviewed"], ["Daniel", "Kim", "applied"],
].map(([first_name, last_name, status], index) => ({
  id: String(index), status, applied_at: "2026-12-15T12:00:00Z",
  candidate: { first_name, last_name, email: `${first_name.toLowerCase()}@example.org` },
  cover_letter: "I design accessible web apps.", resume_url: "/uploads/example.pdf",
}))

test.beforeEach(async ({ page }) => {
  await page.route("/api/auth/refresh", route => route.fulfill({ json: { access_token: "test-session", token_type: "bearer" } }))
  await page.route("/api/auth/me", route => route.fulfill({
    json: { id: "owner", first_name: "Alex", role: "employer" },
  }))
  await page.route("/api/jobs/first", route => route.fulfill({ json: posting }))
})

test("employer sees all-posting metrics and can find a role on another page", async ({ page }) => {
  await page.route("/api/me/hiring-summary", route => route.fulfill({ json: {
    postings: 11, open_postings: 9, last_seven_days: 12,
    stages: { applied: 18, reviewed: 9, shortlisted: 6, accepted: 3, rejected: 5 },
  } }))
  await page.route("/api/jobs?*", route => {
    const params = new URL(route.request().url()).searchParams
    const lastPage = params.get("skip") === "10"
    const filtered = params.get("posting_state") === "closed"
    const items = filtered ? [{ ...posting, status: "closed", title: "Studio coordinator" }]
      : lastPage ? [{ ...posting, title: "Data analyst" }]
      : ["Junior product designer", "Mobile developer", "Engineering intern", "Product analyst",
        "Frontend engineer", "Content strategist", "Research intern", "Backend engineer",
        "Product manager", "QA engineer"].map((title, i) => ({ ...posting, title, id: String(i), application_count: 6 - i % 6 }))
    return route.fulfill({ json: items, headers: { "X-Total-Count": filtered ? "1" : "11" } })
  })
  await page.goto("/dashboard")
  await expect(page.getByText("41", { exact: true })).toBeVisible()
  await expect(page.getByText("12 in the last 7 days")).toBeVisible()
  await expect(page.getByRole("link", { name: "Manage Junior product designer" })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath("overview.png") })
  await page.getByRole("button", { name: "Next page" }).click()
  await expect(page.getByRole("link", { name: "Manage Data analyst" })).toBeVisible()
  await page.getByRole("link", { name: "Manage Data analyst" }).click()
  await page.getByRole("link", { name: "Hiring overview" }).click()
  await expect(page.getByRole("link", { name: "Manage Data analyst" })).toBeVisible()
  await page.getByLabel("Posting status").selectOption("closed")
  await expect(page.getByRole("link", { name: "Manage Studio coordinator" })).toBeVisible()
  await expect(page.getByText("41", { exact: true })).toBeVisible()
})

test("employer searches and reviews applications on a small screen", async ({ page }) => {
  const items = structuredClone(applicants)
  await page.route("/api/jobs/first/pipeline?*", route => {
    const params = new URL(route.request().url()).searchParams
    const query = params.get("q") ?? ""
    const stage = params.get("stage")
    const matches = items.filter(row => row.candidate.email.includes(query))
    const counts = { applied: 0, reviewed: 0, shortlisted: 0, accepted: 0, rejected: 0 }
    for (const item of matches) counts[item.status as keyof typeof counts]++
    const selected = matches.filter(item => !stage || item.status === stage)
    return route.fulfill({ json: { stages: counts, total: selected.length, items: selected } })
  })
  await page.route("/api/applications/0/status", route => {
    const body = route.request().postDataJSON()
    expect(body).toEqual({ expected_status: "applied", status: "shortlisted" })
    items[0].status = body.status
    return route.fulfill({ json: items[0] })
  })
  await page.goto("/employer/jobs/first")
  await expect(page.getByRole("button", { name: /All stages.*4/ })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath("pipeline.png") })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.getByRole("button", { name: /Applied.*2/ }).click()
  await page.getByRole("searchbox").fill("maya")
  await expect(page.getByRole("button", { name: /Applied.*1/ })).toBeVisible()
  expect(page.url()).not.toContain("maya")
  await page.getByRole("button", { name: /Maya Chen/ }).click()
  await expect(page.getByText("I design accessible web apps.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Download résumé" })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath("mobile.png"), fullPage: true })
  expect(await page.locator("body").evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(375)
  await page.getByLabel("Stage for Maya Chen").selectOption("shortlisted")
  await expect(page.getByText("No candidates match these filters.")).toBeVisible()
  await page.getByRole("button", { name: /Shortlisted.*1/ }).click()
  await expect(page.getByLabel("Stage for Maya Chen")).toHaveValue("shortlisted")
})

test("posting editor validates salary and sends only changed fields", async ({ page }) => {
  let job = { ...posting }
  await page.route("/api/jobs/first/pipeline?*", route => route.fulfill({
    json: { items: [], total: 0, stages: { applied: 0, reviewed: 0, shortlisted: 0, accepted: 0, rejected: 0 } },
  }))
  await page.route("/api/jobs/first", route => {
    if (route.request().method() === "PUT") {
      const changes = route.request().postDataJSON()
      expect(changes).toEqual({ title: "Design lead", salary_min: null, requirements: null })
      job = { ...job, ...changes }
    }
    return route.fulfill({ json: job })
  })
  await page.goto("/employer/jobs/first")
  await page.getByRole("button", { name: "Edit posting" }).click()
  await page.getByLabel("Job title").fill("Design lead")
  await page.getByLabel("Minimum salary").fill("80000")
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByRole("alert")).toContainText("Maximum salary")
  await page.getByLabel("Minimum salary").clear()
  await page.getByLabel("Requirements").clear()
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByRole("heading", { name: "Design lead" })).toBeVisible()
  await page.reload()
  await expect(page.getByRole("heading", { name: "Design lead" })).toBeVisible()
})

test("creating a posting opens its hiring workspace", async ({ page }) => {
  await page.route("/api/companies/me", route => route.fulfill({ json: company }))
  await page.route("/api/jobs", route => {
    expect(route.request().postDataJSON()).toMatchObject({
      company_id: company.id, title: posting.title, is_remote: true, deadline: null,
    })
    return route.fulfill({ status: 201, json: posting })
  })
  await page.route("/api/jobs/first/pipeline?*", route => route.fulfill({
    json: { items: [], total: 0, stages: { applied: 0, reviewed: 0, shortlisted: 0, accepted: 0, rejected: 0 } },
  }))
  await page.goto("/post-job")
  await page.getByLabel("Job title").fill(posting.title)
  await page.getByLabel("Description").fill(posting.description)
  await page.getByLabel("Remote position").check()
  await page.getByRole("button", { name: "Publish job" }).click()
  await expect(page.getByRole("heading", { name: "Candidate pipeline" })).toBeVisible()
})
