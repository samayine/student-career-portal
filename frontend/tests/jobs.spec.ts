import { expect, test } from "@playwright/test"

const job = {
  id: "first", title: "Design intern", description: "Design accessible forms.",
  company: { name: "Studio North" }, job_type: "internship", is_remote: true,
  status: "active", application_count: 0, created_at: "2026-01-01T00:00:00Z",
  is_saved: false, has_applied: false,
}

test("filters, sort and page survive opening a role and returning", async ({ page }) => {
  await page.route("**/api/jobs?*", route => route.fulfill({
    json: [job], headers: { "X-Total-Count": "13" },
  }))
  await page.route("**/api/jobs/first", route => route.fulfill({ json: job }))
  await page.goto("/")
  await page.getByRole("searchbox", { name: /job title/i }).fill("Studio North")
  await page.getByRole("button", { name: "Search jobs" }).click()
  await page.getByLabel("Job type").selectOption("internship")
  await expect(page.getByLabel("Job type")).toHaveValue("internship")
  await page.getByLabel("Remote only").click()
  await expect(page.getByLabel("Remote only")).toBeChecked()
  await page.getByLabel("Sort jobs").selectOption("salary")
  await expect(page.getByLabel("Sort jobs")).toHaveValue("salary")
  const request = page.waitForRequest(req => req.url().includes("skip=12"))
  await page.getByRole("button", { name: "Next page" }).click()
  const params = new URL((await request).url()).searchParams
  expect(Object.fromEntries(params)).toMatchObject({
    keyword: "Studio North", job_type: "internship", is_remote: "true", sort: "salary", skip: "12",
  })
  const results = page.url()
  await page.getByRole("link", { name: job.title }).click()
  await page.getByRole("link", { name: "Back to jobs" }).click()
  await expect(page).toHaveURL(results)
  await expect(page.getByText("Page 2 of 2")).toBeVisible()
})

test("mobile search recovers from errors and empty results", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  let unavailable = true
  await page.route("**/api/jobs?*", route => {
    if (unavailable) {
      return route.fulfill({ status: 503, json: {} })
    }
    return route.fulfill({ json: route.request().url().includes("keyword=") ? [] : [job] })
  })
  await page.goto("/jobs?keyword=missing")
  await expect(page.getByText("We couldn’t load jobs.")).toBeVisible()
  unavailable = false
  await page.getByRole("button", { name: "Try again" }).click()
  await page.getByRole("button", { name: "Show all jobs" }).click()
  await expect(page.getByRole("link", { name: job.title })).toBeVisible()
  expect(await page.locator("body").evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(375)
})

test("candidate can save and submit a résumé, then see the application after reload", async ({ page }) => {
  const candidate = { id: "candidate", role: "candidate", first_name: "Sam", last_name: "Test" }
  const resume = "/uploads/00000000-0000-4000-8000-000000000000.pdf"
  let submitted = false
  let saved = false
  await page.route("/api/**", async route => {
    const req = route.request()
    switch (new URL(req.url()).pathname) {
      case "/api/auth/login": return route.fulfill({ json: { access_token: "test-session" } })
      case "/api/auth/me": return route.fulfill({ json: candidate })
      case "/api/users/me/profile": return route.fulfill({ json: { ...candidate, profile: { default_resume_url: resume } } })
      case "/api/jobs/first": return route.fulfill({ json: { ...job, has_applied: submitted, is_saved: saved } })
      case "/api/jobs/first/save":
        saved = req.method() === "POST"
        return route.fulfill({ status: 204 })
      case "/api/jobs/first/apply":
        submitted = req.postDataJSON().resume_url === resume && req.headers().authorization === "Bearer test-session"
        return route.fulfill({ status: submitted ? 201 : 400, json: {} })
      default: return route.fulfill({ status: 404, json: {} })
    }
  })
  await page.goto("/jobs/first")
  await page.getByRole("link", { name: "Sign in to apply" }).click()
  await page.getByLabel("Email").fill("sam@example.org")
  await page.getByLabel("Password", { exact: true }).fill("test-session")
  await page.getByRole("button", { name: "Sign In", exact: true }).click()
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible()
  await page.getByRole("button", { name: "Apply now" }).click()
  await page.getByRole("checkbox").check()
  await page.getByRole("button", { name: "Submit Application" }).click()
  await expect(page.getByRole("link", { name: /Track application/ })).toBeVisible()
  await page.reload()
  await expect(page.getByRole("link", { name: /Track application/ })).toBeVisible()
  await expect(page.getByRole("button", { name: "Apply now" })).toHaveCount(0)
})
