import { useEffect, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { ArrowUpRight, BriefcaseBusiness, Clock3, Plus, Users } from "lucide-react"
import { jobsApi, type HiringSummary, type JobListItem } from "@/api/jobs"
import { displayDate, jobTypes } from "@/features/jobs/presentation"
import { Pagination, PostingBadge, SearchField } from "./Controls"
import { stages, totalApplications } from "./pipeline"

const limit = 10

function Overview({ summary }: { summary: HiringSummary }) {
  const total = totalApplications(summary.stages)
  const metrics = [
    { name: "Open roles", value: summary.open_postings, note: `Of ${summary.postings} postings`, Icon: BriefcaseBusiness },
    { name: "Applications", value: total, note: `${summary.last_seven_days} in the last 7 days`, Icon: Users },
    { name: "Awaiting review", value: summary.stages.applied, note: "In the applied stage", Icon: Clock3 },
  ]
  return (
    <section aria-label="Hiring overview" className="mb-10 grid gap-4 md:grid-cols-3">
      {metrics.map(({ name, value, note, Icon }) => (
        <div key={name} className="flex items-center gap-4 rounded-2xl border bg-card p-5 md:block">
          <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
            <Icon className="text-primary md:order-last" size={19} />{name}
          </div>
          <div className="ml-auto text-right md:text-left">
            <p className="text-3xl font-semibold tabular-nums tracking-tight md:mb-1 md:mt-4 md:text-4xl">{value}</p>
            <p className="text-xs text-muted-foreground sm:text-sm">{note}</p>
          </div>
        </div>
      ))}
      {total > 0 && (
        <div className="rounded-2xl border bg-card p-5 md:col-span-3">
          <h2 className="text-sm font-semibold">Application stages <span className="ml-2 font-normal text-muted-foreground">All postings</span></h2>
          <div aria-hidden className="my-4 flex h-2 overflow-hidden rounded-full">
            {stages.map(({ key, dot }) => <span key={key} className={dot} style={{ width: `${100 * summary.stages[key] / total}%` }} />)}
          </div>
          <dl className="flex flex-wrap justify-between gap-x-4 gap-y-2">
            {stages.map(({ key, label, dot }) => (
              <div key={key} className="flex items-center gap-2 text-sm">
                <dt className="flex items-center gap-2 text-muted-foreground"><span className={`size-2 rounded-full ${dot}`} />{label}</dt>
                <dd className="font-semibold tabular-nums">{summary.stages[key]}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  )
}

export default function EmployerDashboard({ token }: { token: string }) {
  const [summary, setSummary] = useState<HiringSummary>()
  const [summaryError, setSummaryError] = useState(false)
  const [data, setData] = useState<{ items: JobListItem[]; total: number }>()
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  const [params, setParams] = useSearchParams()
  const search = params.get("q") ?? ""
  const status = params.get("state")
  const state = status === "open" || status === "closed" || status === "draft" || status === "expired" ? status : undefined
  const page = Number(params.get("page"))
  const offset = Number.isSafeInteger(page) && page > 1 && page < 1000000 ? (page - 1) * limit : 0

  function change(key: "q" | "state" | "page", value: string) {
    const next = new URLSearchParams(params)
    next.delete("page")
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: key !== "page" })
  }

  useEffect(() => {
    const controller = new AbortController()
    setSummaryError(false)
    jobsApi.hiringSummary(token, controller.signal)
      .then(setSummary)
      .catch(() => { if (!controller.signal.aborted) setSummaryError(true) })
    return () => controller.abort()
  }, [token, retry])

  useEffect(() => {
    const controller = new AbortController()
    setError("")
    setData(undefined)
    const timer = setTimeout(() => {
      jobsApi.search({
        posted_by_me: true, keyword: search.trim(), posting_state: state, skip: offset, limit,
      }, controller.signal, token)
        .then(result => {
          if (controller.signal.aborted) return
          if (offset && offset >= result.total) setParams(previous => { previous.delete("page"); return previous }, { replace: true })
          else setData(result)
        })
        .catch(() => { if (!controller.signal.aborted) setError("Could not load postings.") })
    }, search ? 250 : 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [token, search, state, offset, retry, setParams])

  const filtered = search || state
  return (
    <div className="page-width pb-16 pt-28">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Hiring overview</h1>
        <Link to="/post-job" className="action"><Plus size={18} /> Post a job</Link>
      </div>
      {summary && <Overview summary={summary} />}
      {(summaryError || error) && (
        <p role="alert" className="mb-6 text-sm text-destructive">
          {summaryError ? "Could not load hiring totals. " : ""}{error}
          <button onClick={() => setRetry(value => value + 1)} className="ml-3 underline">Retry</button>
        </p>
      )}
      <section className="rounded-2xl border bg-card">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <h2 className="mr-auto text-xl font-semibold tracking-tight">Job postings</h2>
          <div className="flex flex-col gap-3 sm:w-3/5 sm:flex-row">
            <SearchField label="Search postings" value={search} onChange={value => change("q", value)} />
            <select aria-label="Posting status" className="rounded-xl border bg-background px-3 py-3 text-sm"
              value={state ?? ""} onChange={event => change("state", event.target.value)}>
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="closed">Closed</option>
              <option value="expired">Expired</option>
              <option value="draft">Draft</option>
            </select>
          </div>
        </div>
        {!data && !error && <p role="status" className="p-6 text-sm text-muted-foreground">Loading postings…</p>}
        {data && data.total === 0 && (
          <div className="border-t p-8 text-center text-sm">
            <p>{filtered ? "No postings match your filters." : "Post your first role to start receiving applications."}</p>
            {filtered && <button className="mt-3 text-primary" onClick={() => setParams({})}>Clear filters</button>}
          </div>
        )}
        {data?.items.map(job => (
          <Link key={job.id} to={`/employer/jobs/${job.id}`} state={{ overview: params.toString() }} aria-label={`Manage ${job.title}`}
            className="group grid grid-cols-[1fr_auto] items-center gap-3 border-t p-5 hover:bg-white/[.025] md:grid-cols-[minmax(0,1fr)_105px_135px_170px_20px]">
            <div className="min-w-0">
              <h3 className="break-words font-semibold group-hover:text-primary">{job.title}</h3>
              <p className="mt-1 truncate text-sm text-muted-foreground">{[jobTypes[job.job_type], job.is_remote ? "Remote" : job.location].filter(Boolean).join(" · ")}</p>
            </div>
            <PostingBadge job={job} />
            <span className="text-sm">{job.application_count} {job.application_count === 1 ? "applicant" : "applicants"}</span>
            <span className="text-xs text-muted-foreground md:text-sm">{job.deadline ? "Due " + displayDate(job.deadline) : "No deadline"}</span>
            <ArrowUpRight size={18} className="hidden text-muted-foreground group-hover:text-primary md:block" />
          </Link>
        ))}
        {data && <Pagination total={data.total} offset={offset} limit={limit} onChange={skip => change("page", skip ? String(skip / limit + 1) : "")} />}
      </section>
    </div>
  )
}
