import { authApi } from "@/api/auth"
import { useEffect, useRef, useState } from "react"
import { useNavigate, Link } from "react-router-dom"
import { useAuth } from "@/contexts/AuthContext"
import { AlertCircle, ArrowLeft } from "lucide-react"

export default function OAuthCallback() {
  const started = useRef(false)
  const navigate = useNavigate()
  const { loginWithToken, isLoading } = useAuth()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (isLoading || started.current) return
    started.current = true
    authApi.oauthSession()
      .then(({ access_token }) => loginWithToken(access_token))
      .then(() => navigate("/dashboard", { replace: true }))
      .catch(() => setError("Your sign-in session has expired. Please try again."))
  }, [isLoading, loginWithToken, navigate])

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6 pt-24">
      <div className="w-full max-w-md bg-card border rounded-2xl p-8 text-center">
        {error ? (
          <div className="space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-status-rejected/15 border border-status-rejected/25 text-status-rejected flex items-center justify-center mx-auto">
              <AlertCircle className="w-7 h-7" />
            </div>
            <h2 className="font-heading text-headline-sm font-bold text-foreground">
              Sign in unsuccessful
            </h2>
            <p className="text-body-sm text-muted-foreground">{error}</p>
            <div className="pt-2">
              <Link to="/login" className="action">
                <ArrowLeft className="w-4 h-4" /> Back to sign in
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <img src="/favicon.svg" width="44" height="44" alt="" className="mx-auto" />
            <h2 className="font-heading text-headline-sm font-bold text-foreground">
              Completing sign-in…
            </h2>
            <p className="text-body-sm text-muted-foreground">
              Setting up your Ascent session.
            </p>
            <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mt-4" />
          </div>
        )}
      </div>
    </div>
  )
}
