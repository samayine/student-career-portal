import { Link, useLocation } from "react-router-dom"
import { ArrowUpRight, Bookmark, MapPin } from "lucide-react"
import type { JobListItem } from "@/api/jobs"
import { CompanyMark } from "./CompanyMark"
import { accepting, displayDate, jobTypes, salary } from "./presentation"

interface Props {
  job: JobListItem
  compact?: boolean
  isSaved?: boolean
  busy?: boolean
  onToggleSave?: (id: string, save: boolean) => void
}

export function JobCard({ job, compact, isSaved, busy, onToggleSave }: Props) {
  const location = useLocation()
  const pay = salary(job)
  const place = job.is_remote ? "Remote" : job.location
  return (
    <article className={`group relative flex min-w-0 flex-col gap-5 rounded-2xl border bg-card p-5 transition-colors hover:border-primary/60 focus-within:border-primary sm:p-6 ${compact ? "lg:flex-row lg:items-center" : ""}`}>
      <div className="flex min-w-0 flex-1 items-start gap-4">
        <CompanyMark company={job.company} />
        <div className="min-w-0 break-words pr-8">
          <p className="mb-1 text-sm text-muted-foreground">{job.company.name}</p>
          <h3 className="text-lg font-semibold leading-snug tracking-tight">
            <Link to={`/jobs/${job.id}`} state={{ search: location.pathname + location.search }}
              className="after:absolute after:inset-0 after:rounded-2xl group-hover:text-primary">{job.title}</Link>
          </h3>
        </div>
      </div>
      <div className="pointer-events-none absolute right-4 top-5">
        {onToggleSave ? (
          <button disabled={busy} aria-pressed={isSaved} aria-label={`Save ${job.title}`}
            className="pointer-events-auto relative z-10 rounded-lg p-2 text-muted-foreground hover:bg-muted aria-pressed:text-primary"
            onClick={() => onToggleSave(job.id, !isSaved)}>
            <Bookmark size={18} fill={isSaved ? "currentColor" : "none"} />
          </button>
        ) : <ArrowUpRight aria-hidden size={20} className="pointer-events-none text-muted-foreground group-hover:text-primary" />}
      </div>
      <div className={`flex flex-wrap items-center gap-3 text-sm ${compact ? "lg:w-[31%]" : ""}`}>
        <span className="rounded-md bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">{jobTypes[job.job_type]}</span>
        {place && <span className="flex items-center gap-1 text-muted-foreground"><MapPin size={14} />{place}</span>}
        {!accepting(job) && <span className="text-destructive">Closed</span>}
      </div>
      <div className={`flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-sm ${compact ? "lg:w-[25%] lg:flex-col lg:items-start lg:border-0 lg:pt-0" : ""}`}>
        {pay && <span className="font-medium">{pay}<span className="text-muted-foreground"> / yr</span></span>}
        <span className="text-xs text-muted-foreground">{job.deadline ? "Apply by " + displayDate(job.deadline) : "Posted " + displayDate(job.created_at)}</span>
      </div>
    </article>
  )
}
