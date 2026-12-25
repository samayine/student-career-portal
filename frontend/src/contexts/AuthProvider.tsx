import { useState, useEffect, useCallback, type ReactNode } from "react"
import { authApi, type User, type Registration, type Credentials } from "@/api/auth"
import { AuthContext } from "./AuthContext"

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(localStorage.getItem("token"));
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false
    const initial = localStorage.getItem("token")
    if (!initial) {
      setIsLoading(false)
      return
    }
    authApi.getMe(initial)
      .then(user => { if (!cancelled) setUser(user) })
      .catch(() => {
        if (!cancelled) {
          localStorage.removeItem("token")
          setToken(null)
        }
      })
      .finally(() => { if (!cancelled) setIsLoading(false) })
    return () => { cancelled = true }
  }, [])

  const loginWithToken = useCallback(async (newToken: string) => {
    const userData = await authApi.getMe(newToken)
    localStorage.setItem("token", newToken)
    setToken(newToken)
    setUser(userData)
  }, [])

  const login = async (data: Credentials) => {
    const result = await authApi.login(data)
    await loginWithToken(result.access_token)
  }

  const register = async (data: Registration) => {
    await authApi.register(data);
    await login({ email: data.email, password: data.password });
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem("token");
  };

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
  );
}
