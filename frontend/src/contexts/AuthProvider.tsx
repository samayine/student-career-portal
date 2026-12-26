import { useState, useEffect, useCallback, type ReactNode } from "react"
import { authApi, type User, type Registration, type Credentials } from "@/api/auth"
import { configureTokenRefresh, runSingleFlightRefresh } from "@/api/client"
import { AuthContext } from "./AuthContext"

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const renewAccessToken = useCallback(async () => {
    try {
      const { access_token } = await authApi.refresh()
      setToken(access_token)
      return access_token
    } catch {
      setToken(null)
      setUser(null)
      return null
    }
  }, [])

  useEffect(() => {
    configureTokenRefresh(renewAccessToken)
    return () => configureTokenRefresh(null)
  }, [renewAccessToken])

  useEffect(() => {
    let cancelled = false
    runSingleFlightRefresh()
      .then(async accessToken => {
        if (cancelled || !accessToken) return
        try {
          const account = await authApi.getMe(accessToken)
          if (!cancelled) {
            setToken(accessToken)
            setUser(account)
          }
        } catch {
          if (!cancelled) {
            setToken(null)
            setUser(null)
          }
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => { cancelled = true }
  }, [])

  const loginWithToken = useCallback(async (newToken: string) => {
    const userData = await authApi.getMe(newToken)
    setToken(newToken)
    setUser(userData)
  }, [])

  const login = async (data: Credentials) => {
    const result = await authApi.login(data)
    await loginWithToken(result.access_token)
  }

  const register = async (data: Registration) => {
    await authApi.register(data)
    await login({ email: data.email, password: data.password })
  }

  const logout = () => {
    setUser(null)
    setToken(null)
    authApi.logout().catch(() => {})
  }

  const refreshSession = async () => {
    if (!token) return
    try {
      setUser(await authApi.getMe(token))
    } catch {
      // Keep the active session intact if the refresh request fails transiently.
    }
  }

  return (
    <AuthContext.Provider value={{ user, token, isLoading, login, loginWithToken, register, logout, refreshSession }}>
      {children}
    </AuthContext.Provider>
  )
}
