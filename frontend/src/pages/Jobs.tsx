import { useEffect, useMemo, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { LayoutGrid, List, ChevronLeft, ChevronRight } from "lucide-react"
import { savedJobsApi, type JobQuery, type JobType } from "@/api/jobs"
import { useAuth } from "@/contexts/AuthContext"
import { JobCard } from "@/features/jobs/JobCard"
import { JobSearch } from "@/features/jobs/JobSearch"
import { SearchState } from "@/features/jobs/SearchState"
import { jobTypes } from "@/features/jobs/presentation"
import { useJobs } from "@/features/jobs/useJobs"

const pageSize = 12

function parseQuery(params: URLSearchParams): JobQuery {
  const jobType = params.get("job_type")
  const sort = params.get("sort")
  const page = Number(params.get("page"))
  return {
    keyword: params.get("keyword") || undefined,
    location: params.get("location") || undefined,
    job_type: jobType && Object.hasOwn(jobTypes, jobType) ? jobType as JobType : undefined,
    sort: sort === "salary" || sort === "applicants" ? sort : "newest",
    is_remote: params.get("is_remote") === "true" || undefined,
    limit: pageSize,
    skip: Number.isInteger(page) && page > 0 && page <= 100000 ? (page - 1) * pageSize : 0,
  }
}

export default function Jobs() {
  const [params, setParams] = useSearchParams()
  const query = useMemo(() => parseQuery(params), [params])
  const { results, error, retry } = useJobs(query)
  const { token, user } = useAuth()
  const [saved, setSaved] = useState<Set<string> | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [notice, setNotice] = useState("")
  const [grid, setGrid] = useState(false)
  const page = 1 + (query.skip ?? 0) / pageSize
  const pages = Math.ceil((results?.total ?? 0) / pageSize)
  const filtered = query.keyword || query.location || query.job_type || query.is_remote

  useEffect(() => {
    let active = true
    setSaved(null)
    setNotice("")
    if (user?.role === "candidate" && token) {
      savedJobsApi.list(token)
        .then(jobs => { if (active) setSaved(new Set(jobs.map(job => job.id))) })
        .catch(() => { if (active) setNotice("Your saved jobs are unavailable. Reload to try again.") })
    }
    return () => { active = false }
  }, [user?.role, token])

  async function toggleSave(id: string, save: boolean) {
    if (!token || !saved || pending) return
    setPending(id)
    setNotice("")
    try {
      await (save ? savedJobsApi.save : savedJobsApi.unsave)(id, token)
      const next = new Set(saved)
      if (save) next.add(id)
      else next.delete(id)
      setSaved(next)
    } catch {
      setNotice("Could not update your saved jobs. Try again.")
    } finally {
      setPending(null)
    }
  }

  function change(key: string, value: string) {
    const next = new URLSearchParams(params)
    next.delete("page")
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next)
    if (key === "page") window.scrollTo(0, 0)
  }

  return (
    <div className="page-width min-h-screen pb-20 pt-28">
      <h1 className="mb-7 text-4xl font-semibold tracking-tight">Find jobs</h1>
      <JobSearch filters={params} />
      <div className="mb-9 mt-5 flex flex-wrap items-center gap-4 border-b pb-7 text-sm">
        <select aria-label="Job type" className="rounded-lg border bg-card px-3 py-2.5"
          value={query.job_type ?? ""} onChange={event => change("job_type", event.target.value)}>
          <option value="">All job types</option>
          {Object.entries(jobTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4 accent-primary" checked={!!query.is_remote}
            onChange={event => change("is_remote", event.target.checked ? "true" : "")} /> Remote only
        </label>
        {filtered && <button onClick={() => setParams({})} className="text-primary hover:underline">Clear filters</button>}
      </div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 aria-live="polite" className="text-xl font-semibold tracking-tight">
          {results ? `${results.total} open ${results.total === 1 ? "position" : "positions"}` : "Open positions"}
        </h2>
        <div className="flex items-center gap-4">
          <select aria-label="Sort jobs" className="rounded-lg bg-background py-2 text-sm text-muted-foreground"
            value={query.sort} onChange={event => change("sort", event.target.value)}>
            <option value="newest">Newest first</option>
            <option value="salary">Highest salary</option>
            <option value="applicants">Most applicants</option>
          </select>
          <div className="hidden rounded-lg border p-1 lg:flex">
            {[List, LayoutGrid].map((Icon, i) => (
              <button key={i} aria-label={i ? "Grid view" : "List view"} aria-pressed={grid === !!i}
                className="rounded p-2 text-muted-foreground aria-pressed:bg-muted aria-pressed:text-primary" onClick={() => setGrid(!!i)}>
                <Icon size={16} />
              </button>
            ))}
          </div>
        </div>
      </div>
      {notice && <p className="mb-4 text-sm text-destructive" role="alert">{notice}</p>}
      {results?.items.length ? (
        <div className={`grid gap-4 ${grid ? "lg:grid-cols-3" : ""}`}>
          {results.items.map(job => (
            <JobCard key={job.id} job={job} compact={!grid} isSaved={saved?.has(job.id)}
              busy={!!pending} onToggleSave={saved ? toggleSave : undefined} />
          ))}
        </div>
      ) : <SearchState loading={!results} error={error} retry={retry} reset={filtered || page > 1 ? () => setParams({}) : undefined} />}
      {pages > 1 && (
        <nav aria-label="Job results" className="mt-8 flex items-center justify-center gap-5 text-sm">
          <button disabled={page <= 1} onClick={() => change("page", String(page - 1))} className="rounded-lg border p-3 disabled:opacity-40" aria-label="Previous page"><ChevronLeft size={18} /></button>
          Page {page} of {pages}
          <button disabled={page >= pages} onClick={() => change("page", String(page + 1))} className="rounded-lg border p-3 disabled:opacity-40" aria-label="Next page"><ChevronRight size={18} /></button>
        </nav>
      )}
    </div>
  )
}
