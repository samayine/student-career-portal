import { Link, useLocation } from "react-router-dom"
import { ArrowLeft, Search } from "lucide-react"

export default function NotFound() {
  const { pathname } = useLocation()

  return (
    <div className="page-width flex min-h-[calc(100vh-4rem)] flex-col items-center justify-center py-24 text-center">
      <p className="text-sm font-semibold uppercase tracking-widest text-primary">404</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl">Page not found</h1>
      <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
        The address <span className="break-all font-mono text-foreground">{pathname}</span> doesn’t match a page or open listing.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link to="/" className="action">
          <ArrowLeft size={16} /> Return home
        </Link>
        <Link to="/jobs" className="inline-flex items-center gap-2 rounded-xl border bg-card px-5 py-3 text-sm font-medium hover:bg-muted">
          <Search size={16} className="text-primary" /> Browse jobs
        </Link>
      </div>
    </div>
  )
}
