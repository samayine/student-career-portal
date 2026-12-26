import { expect, test } from "@playwright/test"

const candidate = { id: "candidate", role: "candidate", first_name: "Maya", last_name: "Chen" }

test("login keeps tokens out of web storage and reload restores session via refresh", async ({ page }) => {
  let refreshed = 0
  await page.route("/api/auth/refresh", route => {
    refreshed++
    if (refreshed === 1) return route.fulfill({ status: 401, json: { detail: "Missing refresh session" } })
    return route.fulfill({ json: { access_token: "rotated-session", token_type: "bearer" } })
  })
  await page.route("/api/auth/login", route => {
    return route.fulfill({ json: { access_token: "initial-session", token_type: "bearer" } })
  })
  await page.route("/api/auth/me", route => route.fulfill({ json: candidate }))
  await page.route("/api/me/applications", route => route.fulfill({ json: [] }))
  await page.route("/api/me/saved-jobs", route => route.fulfill({ json: [] }))
  await page.route("/api/users/me/profile", route => route.fulfill({ json: { ...candidate, profile: null } }))

  await page.goto("/login")
  await page.getByLabel("Email").fill("maya@example.org")
  await page.getByLabel("Password", { exact: true }).fill("password123")
  await page.getByRole("button", { name: "Sign In", exact: true }).click()
  await expect(page.getByRole("heading", { name: "My job search" })).toBeVisible()

  const storage = await page.evaluate(() => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
  }))
  expect(storage).toEqual({ local: [], session: [] })

  await page.reload()
  await expect(page.getByRole("heading", { name: "My job search" })).toBeVisible()
  expect(refreshed).toBe(2)
})

test("concurrent 401 responses trigger a single refresh request and retry cleanly", async ({ page }) => {
  let refreshCount = 0
  let bootRefreshDone = false
  await page.route("/api/auth/refresh", async route => {
    refreshCount++
    if (!bootRefreshDone) {
      bootRefreshDone = true
      return route.fulfill({ json: { access_token: "expired-token", token_type: "bearer" } })
    }
    await new Promise(resolve => setTimeout(resolve, 100))
    return route.fulfill({ json: { access_token: "fresh-token", token_type: "bearer" } })
  })
  await page.route("/api/auth/me", route => route.fulfill({ json: candidate }))
  const guard = (body: unknown) => (route: Parameters<Parameters<typeof page.route>[1]>[0]) => {
    if (route.request().headers().authorization !== "Bearer fresh-token") {
      return route.fulfill({ status: 401, json: { detail: "Expired" } })
    }
    return route.fulfill({ json: body })
  }
  await page.route("/api/me/applications", guard([]))
  await page.route("/api/me/saved-jobs", guard([]))
  await page.route("/api/users/me/profile", guard({ ...candidate, profile: null }))

  await page.goto("/dashboard")
  await expect(page.getByRole("heading", { name: "My job search" })).toBeVisible()
  await expect(page.getByText("No applications yet")).toBeVisible()
  // 1 initial boot refresh + 1 shared refresh for all three parallel 401s.
  expect(refreshCount).toBe(2)
})

test("sign out revokes server session and redirects to login", async ({ page }) => {
  let logoutCalls = 0
  await page.route("/api/auth/refresh", route => route.fulfill({
    json: { access_token: "active-session", token_type: "bearer" },
  }))
  await page.route("/api/auth/logout", route => {
    logoutCalls++
    return route.fulfill({ status: 204 })
  })
  await page.route("/api/auth/me", route => route.fulfill({ json: candidate }))
  await page.route("/api/me/applications", route => route.fulfill({ json: [] }))
  await page.route("/api/me/saved-jobs", route => route.fulfill({ json: [] }))
  await page.route("/api/users/me/profile", route => route.fulfill({ json: { ...candidate, profile: null } }))

  await page.goto("/dashboard")
  await page.getByRole("button", { name: "Sign out" }).click()
  await expect(page).toHaveURL(/\/login/)
  expect(logoutCalls).toBe(1)
})
