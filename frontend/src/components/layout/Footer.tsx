import { Link } from "react-router-dom"

export default function Footer() {
  return (
    <footer className="border-t text-sm text-muted-foreground">
      <div className="page-width flex flex-wrap items-center gap-x-6 gap-y-4 py-8">
        <span className="mr-auto flex w-full items-center gap-2 sm:w-auto">
          <img src="/favicon.svg" width="22" height="22" alt="" /> Ascent · {new Date().getFullYear()}
        </span>
        <Link className="quiet-link" to="/jobs">Find jobs</Link>
        <Link className="quiet-link" to="/jobs?job_type=internship">Internships</Link>
        <Link className="quiet-link" to="/privacy">Privacy</Link>
        <Link className="quiet-link" to="/terms">Terms</Link>
      </div>
    </footer>
  )
}
