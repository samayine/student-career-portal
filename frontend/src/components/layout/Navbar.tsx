import { useEffect, useState } from "react"
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom"
import { LogOut, Menu, X } from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"

export default function Navbar() {
  const { user, logout, isLoading } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    setOpen(false)
    window.scrollTo(0, 0)
  }, [pathname])

  const links = [
    ["/jobs", "Find jobs"],
    ...(user ? [["/dashboard", "Dashboard"], ["/settings", "Settings"]] : []),
    ...(user?.role === "employer" ? [["/post-job", "Post a job"]] : []),
    ...(!user && !isLoading ? [["/register?role=employer", "For employers"]] : []),
  ]

  return (
    <header className="fixed inset-x-0 top-0 z-40 border-b border-white/10 bg-background/95 backdrop-blur-md"
      onKeyDown={event => { if (event.key === "Escape") setOpen(false) }}>
      <div className="page-width flex h-16 items-center gap-10">
        <Link to="/" className="flex items-center gap-2 text-[22px] font-semibold tracking-tight">
          <img src="/favicon.svg" width="31" height="31" alt="" /> Ascent
        </Link>
        <nav id="site-links" aria-label="Main" className={`${open ? "flex" : "hidden"} absolute inset-x-0 top-full flex-col gap-5 border-b bg-background p-5 text-sm font-medium md:static md:flex md:flex-1 md:flex-row md:items-center md:gap-7 md:border-0 md:bg-transparent md:p-0`}>
          {links.map(([path, label]) => <NavLink key={path} to={path} onClick={() => setOpen(false)}
            className={({ isActive }) => isActive ? "text-primary" : "quiet-link"}>{label}</NavLink>)}
          {!isLoading && (user ? (
            <div className="flex items-center gap-4 md:ml-auto">
              <span className="max-w-32 truncate">{user.first_name}</span>
              <button onClick={() => { logout(); navigate("/login") }} className="quiet-link flex items-center gap-2"><LogOut size={16} /> Sign out</button>
            </div>
          ) : (
            <div className="flex items-center gap-5 md:ml-auto">
              <Link to="/login" className="hover:text-primary">Sign in</Link>
              <Link to="/register" className="action py-2.5">Create account</Link>
            </div>
          ))}
        </nav>
        <button className="ml-auto p-2 md:hidden" aria-controls="site-links" aria-expanded={open} aria-label="Toggle navigation" onClick={() => setOpen(!open)}>
          {open ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  )
}
