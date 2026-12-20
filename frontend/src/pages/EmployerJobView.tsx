import { useEffect, useState } from "react"
import { Link, useLocation, useParams } from "react-router-dom"
import { ArrowLeft, ArrowUpRight, Pencil } from "lucide-react"
import { jobsApi, type Job } from "@/api/jobs"
import { useAuth } from "@/contexts/AuthContext"
import { displayDate, jobTypes } from "@/features/jobs/presentation"
import { PostingBadge } from "@/features/employer/Controls"
import { postingState } from "@/features/employer/pipeline"
import JobEditor from "@/features/employer/JobEditor"
import CandidatePipeline from "@/features/employer/CandidatePipeline"

export default function EmployerJobView() {
  const { id } = useParams()
  const { token, user } = useAuth()
  if (!id || !user || !token) return null
  return <Workspace key={id} id={id} token={token} owner={user.id} admin={user.role === "admin"} />
}

function Workspace({ id, token, owner, admin }: { id: string; token: string; owner: string; admin: boolean }) {
  const { state } = useLocation()
  const [job, setJob] = useState<Job>()
  const [error, setError] = useState("")
  const [editing, setEditing] = useState(false)
  const [feedback, setFeedback] = useState("")
  const [changing, setChanging] = useState(false)

  useEffect(() => {
    let active = true
    jobsApi.get(id, token)
      .then(result => {
        if (!active) return
        if (result.posted_by !== owner && !admin) setError("You cannot manage this posting.")
        else setJob(result)
      })
      .catch(() => { if (active) setError("Could not load this posting.") })
    return () => { active = false }
  }, [id, token, owner, admin])

  async function togglePosting() {
    if (!job) return
    const status = job.status === "active" ? "closed" : "active"
    setChanging(true)
    setFeedback("")
    try {
      setJob(await jobsApi.update(id, { status }, token))
      setFeedback(status === "closed" ? "Posting closed." : "Posting published.")
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not update the posting.")
    } finally {
      setChanging(false)
    }
  }

  const expired = job?.deadline && Date.parse(job.deadline) <= Date.now()
  return (
    <div className="page-width pb-20 pt-24">
      <Link to={{ pathname: "/dashboard", search: state?.overview }} className="quiet-link mb-7 inline-flex items-center gap-2 text-sm">
        <ArrowLeft size={16} /> Hiring overview
      </Link>
      {error ? <p role="alert">{error}</p> : !job ? <p role="status">Loading posting…</p> : editing ? (
        <JobEditor job={job} company={job.company} token={token} onCancel={() => setEditing(false)}
          onSaved={updated => { setJob(updated); setEditing(false); setFeedback("Changes saved.") }} />
      ) : (
        <>
          <div className="mb-7 flex flex-wrap items-start justify-between gap-5">
            <div className="min-w-0">
              <div className="mb-3 flex items-center gap-3">
                <PostingBadge job={job} />
                <Link className="quiet-link inline-flex items-center gap-1 text-sm" to={`/jobs/${id}`}>View posting <ArrowUpRight size={15} /></Link>
              </div>
              <h1 className="break-words text-3xl font-semibold tracking-tight sm:text-4xl">{job.title}</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {[jobTypes[job.job_type], job.is_remote ? "Remote" : job.location, job.deadline && "Deadline " + displayDate(job.deadline)].filter(Boolean).join(" · ")}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button className="action" disabled={changing} onClick={() => { setEditing(true); setFeedback(""); window.scrollTo(0, 0) }}>
                <Pencil size={16} /> Edit posting
              </button>
              <button className="rounded-xl border px-4 py-3 text-sm font-medium hover:bg-card disabled:opacity-50"
                onClick={togglePosting} disabled={changing || Boolean(expired && job.status !== "active")}>
                {changing ? "Updating…" : job.status === "active" ? "Close posting" : "Publish posting"}
              </button>
            </div>
          </div>
          {expired && <p className="mb-4 text-sm text-status-reviewed">
            {postingState(job) === "expired" ? "Extend or remove the deadline to resume applications." : "Update the deadline before publishing."}
          </p>}
          {feedback && <p role="status" className="mb-4 text-sm text-primary">{feedback}</p>}
          <CandidatePipeline jobId={id} token={token} />
        </>
      )}
    </div>
  )
}
