export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:8000/api").replace(/\/$/, "")

const NO_REFRESH_PATHS = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/logout",
  "/auth/oauth/session",
])

let refreshHandler: (() => Promise<string | null>) | null = null
let inFlightRefresh: Promise<string | null> | null = null

export function configureTokenRefresh(handler: (() => Promise<string | null>) | null) {
  refreshHandler = handler
}

export function runSingleFlightRefresh(): Promise<string | null> {
  if (!refreshHandler) return Promise.resolve(null)
  if (!inFlightRefresh) {
    inFlightRefresh = refreshHandler().finally(() => {
      inFlightRefresh = null
    })
  }
  return inFlightRefresh
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function toApiError(response: Response): Promise<ApiError> {
  const { detail } = await response.json().catch(() => ({}))
  const message = Array.isArray(detail)
    ? detail.map(issue => [issue.loc?.at(-1), issue.msg].filter(Boolean).join(" — ")).join(". ")
    : detail
  return new ApiError(response.status, message || `Request failed (${response.status})`)
}

export async function request(
  path: string,
  options: RequestInit = {},
  token?: string | null,
  allowRetry = true,
): Promise<Response> {
  const headers = new Headers(options.headers)
  if (typeof options.body === "string") headers.set("Content-Type", "application/json")
  if (token) headers.set("Authorization", `Bearer ${token}`)
  const response = await fetch(`${API_URL}${path}`, { ...options, headers })
  if (
    response.status === 401 &&
    allowRetry &&
    token &&
    refreshHandler &&
    !NO_REFRESH_PATHS.has(path)
  ) {
    const nextToken = await runSingleFlightRefresh()
    if (nextToken) return request(path, options, nextToken, false)
  }
  if (!response.ok) throw await toApiError(response)
  return response
}

export async function apiFetch<T>(path: string, options?: RequestInit, token?: string | null): Promise<T> {
  const response = await request(path, options, token)
  return response.status === 204 ? undefined as T : response.json()
}
