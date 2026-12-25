import { useEffect, useState } from "react"
import { ChevronDown, Mail, RefreshCw } from "lucide-react"
import {
  applicationsApi, type ApplicationStatus, type ApplicationWithCandidate,
  type CandidatePage, type CandidateQuery,
} from "@/api/jobs"
import { ApiError } from "@/api/client"
import ResumeDownload from "@/components/ResumeDownload"
import { displayDate } from "@/features/jobs/presentation"
import { Pagination, SearchField } from "./Controls"
import { stages, totalApplications } from "./pipeline"

const initialQuery: CandidateQuery = { q: "", stage: "", sort: "newest", skip: 0, limit: 10 }

function CandidateRow({ application, disabled, onChange }: {
  application: ApplicationWithCandidate
  disabled: boolean
  onChange: (stage: ApplicationStatus) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const { candidate, id, applied_at, status, cover_letter, resume_url } = application
  const name = `${candidate.first_name} ${candidate.last_name}`
  const stage = stages.find(item => item.key === status)
  return (
    <article className="border-t p-4 sm:px-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button className="flex min-w-0 flex-1 items-center gap-3 text-left hover:text-primary"
          aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}>
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary/10 text-sm font-semibold uppercase text-secondary">
            {candidate.first_name[0]}{candidate.last_name[0]}
          </span>
          <span className="min-w-0">
            <span className="block break-words font-medium">{name}</span>
            <span className="block truncate text-sm text-muted-foreground">{candidate.email}</span>
          </span>
          <ChevronDown size={16} className={`shrink-0 text-muted-foreground ${expanded ? "rotate-180" : ""}`} />
        </button>
        <div className="flex items-center justify-between gap-3 sm:gap-8">
          <span className="text-xs text-muted-foreground sm:text-sm">Applied {displayDate(applied_at)}</span>
          <label className="flex items-center gap-2 rounded-xl border bg-background px-3 focus-within:ring-2 focus-within:ring-primary">
            <span className={`size-2 rounded-full ${stage?.dot}`} />
            <select aria-label={`Stage for ${name}`} value={status} disabled={disabled}
              onChange={event => onChange(event.target.value as ApplicationStatus)}
              className="w-28 bg-background py-2.5 text-sm outline-none disabled:opacity-60">
              {stages.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
        </div>
      </div>
      <div id={id} hidden={!expanded} className="mt-4 rounded-xl bg-background p-5 text-sm">
        <h3 className="font-medium">Cover letter</h3>
        <p className="mt-2 max-w-3xl whitespace-pre-line break-words leading-relaxed text-muted-foreground">
          {cover_letter?.trim() || "No cover letter submitted."}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t pt-3">
          {resume_url ? <ResumeDownload url={resume_url} /> : <span className="text-muted-foreground">No résumé attached</span>}
          <a className="inline-flex items-center gap-2 text-primary hover:underline" href={`mailto:${candidate.email}`}>
            <Mail size={16} /> Email candidate
          </a>
        </div>
      </div>
    </article>
  )
}

export default function CandidatePipeline({ jobId, token }: { jobId: string; token: string }) {
  const [query, setQuery] = useState(initialQuery)
  const [page, setPage] = useState<CandidatePage>()
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState("")
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setFailed(false)
    const timer = setTimeout(async () => {
      try {
        const result = await applicationsApi.pipeline(jobId, query, token, controller.signal)
        if (controller.signal.aborted) return
        // Moving the last person on a filtered page can remove the page itself.
        if (query.skip && query.skip >= result.total) {
          setQuery({ ...query, skip: Math.max(0, query.skip - query.limit) })
          return
        }
        setPage(result)
        setLoading(false)
      } catch {
        if (!controller.signal.aborted) {
          setFailed(true)
          setLoading(false)
        }
      }
    }, query.q ? 250 : 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [jobId, query, token, refresh])

  function filter(change: Partial<CandidateQuery>) {
    setFeedback("")
    setPage(undefined)
    setQuery(previous => ({ ...previous, skip: 0, ...change }))
  }

  async function move(application: ApplicationWithCandidate, status: ApplicationStatus) {
    setSaving(true)
    setFeedback("")
    try {
      await applicationsApi.updateStatus(application.id, status, token, application.status)
      const label = stages.find(stage => stage.key === status)?.label
      setFeedback(`${application.candidate.first_name} ${application.candidate.last_name} moved to ${label}.`)
      setRefresh(value => value + 1)
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setFeedback("Someone else updated this application. Check the latest stage before trying again.")
        setRefresh(value => value + 1)
      } else {
        setFeedback("Could not update the stage. Please try again.")
      }
    } finally {
      setSaving(false)
    }
  }

  const counts = page?.stages
  const filtered = Boolean(query.q || query.stage)
  return (
    <section aria-label="Candidate pipeline" className="border-t pt-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">Candidate pipeline</h2>
        <button className="quiet-link flex items-center gap-2 text-sm" disabled={loading || saving}
          onClick={() => { setFeedback(""); setRefresh(value => value + 1) }}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>
      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[{ key: "" as const, label: "All stages", dot: "bg-foreground" }, ...stages].map(({ key, label, dot }) => (
          <button key={key} aria-pressed={query.stage === key} onClick={() => filter({ stage: key })}
            className="flex items-center justify-between gap-2 rounded-xl border bg-card px-3 py-4 text-sm hover:border-primary/60 aria-pressed:border-primary aria-pressed:bg-primary/10">
            <span className="flex items-center gap-2"><span className={`size-2 rounded-full ${dot}`} />{label}</span>
            <span className="font-semibold tabular-nums">{counts && !failed ? key ? counts[key] : totalApplications(counts) : "–"}</span>
          </button>
        ))}
      </div>
      <div className="rounded-2xl border bg-card">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:px-6">
          <SearchField label="Search by name or email" value={query.q} onChange={q => filter({ q })} />
          <select aria-label="Sort candidates" className="rounded-xl border bg-background px-3 py-3 text-sm"
            value={query.sort} onChange={event => filter({ sort: event.target.value as CandidateQuery["sort"] })}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
        {feedback && <p role="status" className="px-6 pb-4 text-sm text-primary">{feedback}</p>}
        {failed ? (
          <p role="alert" className="border-t p-8 text-center text-sm text-destructive">
            Could not load candidates. <button className="underline" onClick={() => setRefresh(value => value + 1)}>Retry</button>
          </p>
        ) : !page ? (
          <p role="status" className="border-t p-8 text-center text-sm text-muted-foreground">Loading candidates…</p>
        ) : !page.total ? (
          <div className="border-t p-10 text-center text-sm">
            {filtered ? (
              <><p>No candidates match these filters.</p><button className="mt-3 text-primary" onClick={() => filter(initialQuery)}>Clear filters</button></>
            ) : <p>Applications will appear here when candidates apply.</p>}
          </div>
        ) : (
          <>
            {page.items.map(application => (
              <CandidateRow key={application.id} application={application} disabled={saving || loading}
                onChange={status => move(application, status)} />
            ))}
            <Pagination total={page.total} offset={query.skip} limit={query.limit} onChange={skip => filter({ skip })} />
          </>
        )}
      </div>
    </section>
  )
}
