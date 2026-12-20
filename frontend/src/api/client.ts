export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:8000/api").replace(/\/$/, "")

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function request(path: string, options: RequestInit = {}, token?: string | null) {
  const headers = new Headers(options.headers)
  if (typeof options.body === "string") headers.set("Content-Type", "application/json")
  if (token) headers.set("Authorization", `Bearer ${token}`)
  const response = await fetch(`${API_URL}${path}`, { ...options, headers })
  if (!response.ok) {
    const { detail } = await response.json().catch(() => ({}))
    const message = Array.isArray(detail)
      ? detail.map(issue => [issue.loc?.at(-1), issue.msg].filter(Boolean).join(" — ")).join(". ")
      : detail
    throw new ApiError(response.status, message || `Request failed (${response.status})`)
  }
  return response
}

export async function apiFetch<T>(path: string, options?: RequestInit, token?: string | null): Promise<T> {
  const response = await request(path, options, token)
  return response.status === 204 ? undefined as T : response.json()
}
