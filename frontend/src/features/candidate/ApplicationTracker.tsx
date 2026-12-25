import { useEffect, useRef, useState } from "react"
import { Link, useLocation, useSearchParams } from "react-router-dom"
import { ArrowUpRight, ChevronDown, RefreshCw } from "lucide-react"
import { ApiError } from "@/api/client"
import { applicationsApi, type ApplicationWithJob, type CandidateStatus } from "@/api/jobs"
import ResumeDownload from "@/components/ResumeDownload"
import { CompanyMark } from "@/features/jobs/CompanyMark"
import { displayDate } from "@/features/jobs/presentation"

const stages: Record<CandidateStatus, { label: string; color: string }> = {
  applied: { label: "Applied", color: "text-status-applied bg-status-applied/10" },
  reviewed: { label: "Reviewed", color: "text-status-reviewed bg-status-reviewed/10" },
  shortlisted: { label: "Shortlisted", color: "text-status-shortlisted bg-status-shortlisted/10" },
  accepted: { label: "Accepted", color: "text-status-accepted bg-status-accepted/10" },
  rejected: { label: "Not selected", color: "text-status-rejected bg-status-rejected/10" },
  withdrawn: { label: "Withdrawn", color: "text-muted-foreground bg-muted" },
}

function History({ application, onWithdraw }: {
  application: ApplicationWithJob; onWithdraw: () => void
}) {
  const location = useLocation()
  const { applied_at, changes, job, resume_url, cover_letter } = application
  const events = [{ status: "applied" as const, changed_at: applied_at }, ...changes]
  return (
    <div className="mx-4 mb-4 rounded-xl bg-background p-4 text-sm sm:mx-5 sm:mb-5 sm:p-5">
      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <h3 className="font-semibold">Application history</h3>
          <ol className="mt-4">
            {events.map(({ status, changed_at }, index) => (
              <li key={index} className="relative flex gap-3 pb-4 last:pb-0">
                <span aria-hidden className="flex w-3 shrink-0 justify-center">
                  {index < events.length - 1 && <span className="absolute top-3 h-full border-l" />}
                  <span className={`relative mt-1 size-3 rounded-full border-2 border-background ring-1 ring-current ${stages[status].color}`}>
                    <span className="block size-full rounded-full bg-current" />
                  </span>
                </span>
                <div>
                  <p>{index === 0 ? "Application submitted" : stages[status].label}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {changed_at ? <time dateTime={changed_at}>{displayDate(changed_at)} · {new Date(changed_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time> : "Date unavailable"}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div className="min-w-0">
          <h3 className="mb-2 font-semibold">Your submission</h3>
          {resume_url ? <ResumeDownload url={resume_url} /> : <p className="text-muted-foreground">No résumé attached</p>}
          {cover_letter?.trim() ? <details className="mt-2">
            <summary className="cursor-pointer text-primary">Cover letter</summary>
            <p className="mt-3 whitespace-pre-line break-words leading-relaxed text-muted-foreground">{cover_letter}</p>
          </details> : <p className="mt-2 text-muted-foreground">No cover letter</p>}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        {job.status !== "draft" && <Link to={`/jobs/${job.id}`} state={{ search: location.pathname + location.search }}
          className="inline-flex items-center gap-1 text-primary">View job <ArrowUpRight size={15} /></Link>}
        {application.can_withdraw && <button onClick={onWithdraw} className="text-destructive hover:underline">Withdraw application</button>}
      </div>
    </div>
  )
}

function ConfirmWithdrawal({ application, token, onClose, onRefresh }: {
  application: ApplicationWithJob; token: string; onClose: () => void; onRefresh: (message: string) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  async function confirm() {
    setBusy(true)
    try {
      await applicationsApi.withdraw(application, token)
      onRefresh(`You withdrew your application for ${application.job.title}.`)
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        onRefresh("This application changed. Check its latest status before trying again.")
      } else {
        setError("Could not confirm withdrawal. Refresh your applications to check the current status.")
        setBusy(false)
      }
    }
  }

  return (
    <dialog ref={ref} aria-labelledby="withdraw-title" onCancel={event => { event.preventDefault(); if (!busy) onClose() }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border bg-card p-6 text-foreground backdrop:bg-black/70">
      <h2 id="withdraw-title" className="text-xl font-semibold">Withdraw application?</h2>
      <p className="mt-3 break-words text-sm leading-relaxed text-muted-foreground">
        You’ll leave the candidate list for <strong className="text-foreground">{application.job.title}</strong> at {application.job.company.name}.
        You can still view your history, but you won’t be able to undo this or apply again.
      </p>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <div className="mt-6 flex flex-wrap justify-end gap-3 text-sm font-medium">
        <button className="rounded-xl border px-4 py-3" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="rounded-xl bg-destructive px-4 py-3 text-destructive-foreground" disabled={busy} onClick={confirm}>
          {busy ? "Withdrawing…" : "Confirm withdrawal"}
        </button>
      </div>
    </dialog>
  )
}

export default function ApplicationTracker({ items, token, onRefresh }: {
  items: ApplicationWithJob[]; token: string; onRefresh: (message: string) => void
}) {
  const [params, setParams] = useSearchParams()
  const [pending, setPending] = useState<ApplicationWithJob>()
  const filters = [
    { key: "", label: "All", rows: items },
    { key: "active", label: "In progress", rows: items.filter(a => a.can_withdraw) },
    { key: "decisions", label: "Decisions", rows: items.filter(a => a.status === "accepted" || a.status === "rejected") },
    { key: "withdrawn", label: "Withdrawn", rows: items.filter(a => a.status === "withdrawn") },
  ]
  const filter = filters.find(f => f.key === params.get("filter")) ?? filters[0]
  const selected = params.get("job")
  const expandedRow = useRef<HTMLElement>(null)

  useEffect(() => {
    // A direct link may open an older application below the visible rows.
    const row = expandedRow.current
    if (row && row.getBoundingClientRect().top > window.innerHeight - 120) row.scrollIntoView()
  }, [selected])

  function select(job?: string, key = filter.key) {
    const next = new URLSearchParams()
    if (key) next.set("filter", key)
    if (job) next.set("job", job)
    setParams(next, { replace: true })
  }

  return (
    <section aria-label="Application tracker">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">Application tracker</h2>
        <button className="quiet-link flex items-center gap-2 text-sm" onClick={() => onRefresh("")}><RefreshCw size={15} /> Refresh</button>
      </div>
      {!items.length ? (
        <div className="rounded-2xl border bg-card p-10 text-center">
          <h3 className="font-medium">No applications yet</h3>
          <p className="mt-2 text-sm text-muted-foreground">Your first application and its updates will appear here.</p>
          <Link className="action mt-5" to="/jobs">Browse jobs</Link>
        </div>
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {filters.map(({ key, label, rows }) => (
              <button key={key} aria-pressed={filter.key === key} onClick={() => select(undefined, key)}
                className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-sm text-muted-foreground hover:border-primary/70 aria-pressed:border-primary/40 aria-pressed:bg-primary/10 aria-pressed:text-primary">
                {label} <span className="font-semibold tabular-nums">{rows.length}</span>
              </button>
            ))}
          </div>
          {!filter.rows.length && <p className="rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground">No applications in this group.</p>}
          <div className="space-y-3">
            {filter.rows.map(application => {
              const { job, status, applied_at } = application
              const expanded = selected === job.id
              return (
                <article key={application.id} ref={expanded ? expandedRow : null} className={`scroll-mt-24 rounded-2xl border bg-card ${expanded ? "border-primary/40" : "hover:border-primary/30"}`}>
                  <button aria-expanded={expanded} onClick={() => select(expanded ? undefined : job.id)}
                    className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-3 rounded-2xl p-4 text-left sm:grid-cols-[auto_1fr_auto_auto] sm:gap-x-4 sm:p-5">
                    <CompanyMark company={job.company} />
                    <span className="min-w-0 break-words">
                      <span className="block font-semibold tracking-tight">{job.title}</span>
                      <span className="mt-1 block text-sm text-muted-foreground">{job.company.name}</span>
                    </span>
                    <span className="col-span-3 row-start-2 flex flex-wrap items-center justify-between gap-2 sm:col-span-1 sm:col-start-3 sm:row-start-1 sm:flex-col sm:items-end">
                      <span className={`rounded-full px-3 py-1 text-xs font-medium ${stages[status].color}`}>{stages[status].label}</span>
                      <span className="text-xs text-muted-foreground">Applied {displayDate(applied_at)}</span>
                    </span>
                    <ChevronDown size={17} className={`text-muted-foreground ${expanded ? "rotate-180" : ""}`} />
                  </button>
                  {expanded && <History application={application} onWithdraw={() => setPending(application)} />}
                </article>
              )
            })}
          </div>
        </>
      )}
      {pending && <ConfirmWithdrawal application={pending} token={token} onClose={() => setPending(undefined)}
        onRefresh={message => { select(pending.job.id, ""); onRefresh(message) }} />}
    </section>
  )
}
