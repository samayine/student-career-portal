import { useEffect, useState } from "react"
import { Link, useLocation, useParams } from "react-router-dom"
import { ArrowLeft, Bookmark, Check, Copy, ExternalLink } from "lucide-react"
import { jobsApi, applicationsApi, savedJobsApi, uploadsApi, type Job } from "@/api/jobs"
import { useAuth } from "@/contexts/AuthContext"
import { ApplyModal } from "@/features/jobs/ApplyModal"
import { CompanyMark } from "@/features/jobs/CompanyMark"
import { accepting, displayDate, jobTypes, salary } from "@/features/jobs/presentation"

export default function JobDetail() {
  const { id } = useParams()
  const { token } = useAuth()
  const [job, setJob] = useState<Job | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    let active = true
    setJob(null)
    setError("")
    if (id) jobsApi.get(id, token)
      .then(result => { if (active) setJob(result) })
      .catch(error => { if (active) setError(error.message) })
    return () => { active = false }
  }, [id, token])

  if (!job) return (
    <div className="mx-auto max-w-5xl px-6 pt-32">
      <p role="status">{error || "Loading position…"}</p>
      {error && <Link className="mt-6 inline-block text-primary" to="/jobs">Browse jobs</Link>}
    </div>
  )
  return <Posting key={job.id} job={job} />
}

function Posting({ job }: { job: Job }) {
  const { user, token } = useAuth()
  const location = useLocation()
  const [applied, setApplied] = useState(job.has_applied)
  const [saved, setSaved] = useState(job.is_saved)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState("")
  const [showForm, setShowForm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")
  const candidate = user?.role === "candidate"
  const company = job.company
  const pay = salary(job)
  const count = job.application_count + Number(applied && !job.has_applied)
  const back = location.state?.search || "/jobs"

  async function toggleSaved() {
    if (!token) return
    setSaving(true)
    setFeedback("")
    try {
      await (saved ? savedJobsApi.unsave : savedJobsApi.save)(job.id, token)
      setSaved(!saved)
    } catch {
      setFeedback("Could not update your saved jobs. Try again.")
    } finally {
      setSaving(false)
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setFeedback("Link copied.")
    } catch {
      setFeedback("Copy the link from your browser’s address bar.")
    }
  }

  async function apply(coverLetter: string, file: File | null, existing?: string | null) {
    if (!token) return
    setSubmitting(true)
    setError("")
    try {
      const resume = file ? (await uploadsApi.upload(file, token)).url : existing
      await applicationsApi.apply(job.id, { cover_letter: coverLetter, resume_url: resume }, token)
      setApplied(true)
      setShowForm(false)
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not send your application.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-[1120px] px-5 pb-20 pt-24 sm:px-8">
      {showForm && <ApplyModal jobTitle={job.title} companyName={company.name} error={error}
        onClose={() => setShowForm(false)} onSubmit={apply} isLoading={submitting} />}
      <Link to={back} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary">
        <ArrowLeft size={16} /> {back.startsWith("/dashboard") ? "Back to dashboard" : "Back to jobs"}
      </Link>
      <div className="my-8 flex items-center gap-4">
        <CompanyMark company={company} />
        <div className="min-w-0 break-words">
          <p className="mb-1 text-sm text-primary">{company.name}</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{job.title}</h1>
        </div>
      </div>
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_340px] lg:gap-16">
        <aside className="rounded-2xl border bg-card p-6 lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1">
          <dl className="space-y-4 text-sm">
            {[
              ["Location", job.is_remote ? "Remote" : job.location],
              ["Job type", jobTypes[job.job_type]],
              ["Annual salary", pay],
              ["Posted", displayDate(job.created_at)],
              ["Apply by", job.deadline && displayDate(job.deadline)],
              ["Applicants", String(count)],
            ].map(([title, value]) => value && (
              <div key={title} className="flex justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">{title}</dt>
                <dd className="text-right font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-6 border-t pt-5">
            {applied ? (
              <Link to={`/dashboard?job=${job.id}`} className="flex items-center gap-2 text-sm text-primary">
                <Check size={18} /> {job.application_status === "withdrawn" ? "Withdrawn · View history" : "Applied · Track application"}
              </Link>
            ) : !accepting(job) ? (
              <p className="text-sm">Applications are closed.</p>
            ) : candidate ? (
              <button onClick={() => { setError(""); setShowForm(true) }} className="w-full rounded-xl bg-primary py-3 font-semibold text-primary-foreground">Apply now</button>
            ) : !user ? (
              <Link to="/login" state={{ from: location }} className="block rounded-xl bg-primary py-3 text-center font-semibold text-primary-foreground">Sign in to apply</Link>
            ) : user.id === job.posted_by ? (
              <Link to={`/employer/jobs/${job.id}`} className="text-primary">Manage applications</Link>
            ) : <p className="text-sm text-muted-foreground">Only candidates can apply.</p>}
            <div className="mt-3 flex gap-2 text-sm">
              {candidate && <button onClick={toggleSaved} aria-pressed={saved} disabled={saving} className="flex flex-1 items-center justify-center gap-2 rounded-lg border py-2.5 hover:bg-muted">
                <Bookmark size={16} fill={saved ? "currentColor" : "none"} /> {saved ? "Saved" : "Save"}
              </button>}
              <button onClick={copyLink} className="flex flex-1 items-center justify-center gap-2 rounded-lg border py-2.5 hover:bg-muted"><Copy size={16} /> Copy link</button>
            </div>
            {feedback && <p role="status" className="mt-3 text-sm text-primary">{feedback}</p>}
          </div>
        </aside>
        <article className="min-w-0 space-y-9 break-words border-t pt-6">
          {[
            ["About the role", job.description],
            ["Requirements", job.requirements],
            [`About ${company.name}`, company.description],
          ].map(([title, body]) => body && (
            <section key={title}>
              <h2 className="mb-3 text-xl font-semibold tracking-tight">{title}</h2>
              <p className="whitespace-pre-line leading-7 text-foreground/80">{body}</p>
            </section>
          ))}
          {company.website && /^https?:\/\//i.test(company.website) && (
            <a href={company.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm text-primary">Company website <ExternalLink size={15} /></a>
          )}
        </article>
      </div>
    </div>
  )
}
