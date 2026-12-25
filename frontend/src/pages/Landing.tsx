import { Link } from "react-router-dom"
import { ArrowRight } from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import { JobCard } from "@/features/jobs/JobCard"
import { JobSearch } from "@/features/jobs/JobSearch"
import { SearchState } from "@/features/jobs/SearchState"
import Terrain from "@/features/jobs/Terrain"
import { useJobs } from "@/features/jobs/useJobs"

const latest = { limit: 3 }

export default function Landing() {
  const { results, error, retry } = useJobs(latest)
  const { user } = useAuth()
  return (
    <div className="pt-16">
      <section className="relative isolate overflow-hidden border-b bg-[radial-gradient(ellipse_at_78%_40%,#123333,transparent_48%)]">
        <div className="page-width relative">
          <Terrain />
          <div className="relative py-14 sm:py-20 lg:py-24">
            <p className="mb-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-[.18em] text-primary">
              <span className="h-px w-7 bg-primary" /> Jobs &amp; hiring
            </p>
            <h1 className="text-[clamp(2.75rem,5.5vw,5rem)] font-semibold leading-[1.05] tracking-[-.055em]">
              Your next role<br /><span className="text-primary">starts here.</span>
            </h1>
            <p className="mb-8 mt-5 max-w-md text-base leading-relaxed text-muted-foreground sm:text-lg">
              Find internships and entry-level roles, save your favorites, and track every application.
            </p>
            <div className="max-w-[710px]"><JobSearch /></div>
            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm">
              <span className="text-muted-foreground">Explore</span>
              <Link className="hover:text-primary" to="/jobs?job_type=internship">Internships</Link>
              <Link className="hover:text-primary" to="/jobs?is_remote=true">Remote jobs</Link>
              <Link className="hover:text-primary" to="/jobs?job_type=part_time">Part-time</Link>
            </div>
          </div>
        </div>
      </section>
      <section className="page-width py-12">
        <div className="mb-6 flex items-center justify-between gap-4">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Latest openings</h2>
          <Link to="/jobs" className="flex shrink-0 items-center gap-2 text-sm font-medium text-primary hover:underline">
            All jobs <ArrowRight size={17} />
          </Link>
        </div>
        {results?.items.length ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {results.items.map(job => <JobCard key={job.id} job={job} />)}
          </div>
        ) : <SearchState loading={!results} error={error} retry={retry} />}
        {user?.role !== "candidate" && (
          <div className="mt-12 flex flex-wrap items-center justify-between gap-6 border-t pt-10">
            <div>
              <h2 className="text-xl font-semibold">Hiring for your team?</h2>
              <p className="mt-1 text-sm text-muted-foreground">Post a role, review résumés, and shortlist candidates.</p>
            </div>
            <Link className="action" to={user ? "/post-job" : "/register?role=employer"}>
              Post a job <ArrowRight size={17} />
            </Link>
          </div>
        )}
      </section>
    </div>
  )
}
