import { useState } from "react"
import { Link, useLocation, useSearchParams } from "react-router-dom"
import { ArrowUpRight, Bookmark, FileText, Search, UserRound } from "lucide-react"
import { applicationsApi, savedJobsApi, type JobListItem } from "@/api/jobs"
import { usersApi } from "@/api/users"
import { JobCard } from "@/features/jobs/JobCard"
import { accepting, displayDate } from "@/features/jobs/presentation"
import ApplicationTracker from "./ApplicationTracker"
import { ProfileEditor, ProfileProgress } from "./CandidateProfile"
import { useResource } from "./useResource"

function LoadState({ name, failed, reload }: { name: string; failed: boolean; reload: () => void }) {
  return failed ? (
    <p role="alert" className="rounded-2xl border bg-card p-6 text-sm">
      Could not load {name}. <button onClick={reload} className="text-primary underline">Retry</button>
    </p>
  ) : <p role="status" className="p-6 text-sm text-muted-foreground">Loading {name}…</p>
}

function SavedJobs({ jobs, token, onRemove }: { jobs: JobListItem[]; token: string; onRemove: (id: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function remove(id: string) {
    setBusy(true)
    setError("")
    try {
      await savedJobsApi.unsave(id, token)
      onRemove(id)
    } catch {
      setError("Could not remove this job. Try again.")
    } finally {
      setBusy(false)
    }
  }

  if (!jobs.length) return (
    <div className="rounded-2xl border bg-card p-10 text-center">
      <h2 className="font-semibold">No saved jobs</h2>
      <p className="mt-2 text-sm text-muted-foreground">Bookmark a job to come back to it later.</p>
      <Link to="/jobs" className="action mt-5">Browse jobs</Link>
    </div>
  )
  return (
    <section aria-label="Saved jobs" className="space-y-4">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {jobs.map(job => <JobCard key={job.id} job={job} isSaved busy={busy} onToggleSave={remove} />)}
    </section>
  )
}

function Deadlines({ jobs }: { jobs: JobListItem[] }) {
  const location = useLocation()
  const upcoming = jobs.filter((job): job is JobListItem & { deadline: string } => Boolean(job.deadline) && accepting(job))
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline)).slice(0, 3)
  if (!upcoming.length) return null
  return (
    <section className="rounded-2xl border bg-card p-6">
      <h2 className="font-semibold">Saved job deadlines</h2>
      {upcoming.map(job => (
        <Link key={job.id} to={`/jobs/${job.id}`} state={{ search: location.pathname + location.search }}
          className="mt-4 block border-t pt-4 text-sm hover:text-primary">
          <span className="flex items-center justify-between gap-2">
            <span className="min-w-0 break-words font-medium">{job.title}</span><ArrowUpRight size={15} className="shrink-0" />
          </span>
          <span className="mt-1 block text-xs text-muted-foreground">Apply by {displayDate(job.deadline)}</span>
        </Link>
      ))}
    </section>
  )
}

export default function CandidateDashboard({ token }: { token: string }) {
  const [params] = useSearchParams()
  const [feedback, setFeedback] = useState("")
  const applications = useResource(applicationsApi.getMyApplications, token)
  const saved = useResource(savedJobsApi.list, token)
  const user = useResource(usersApi.getMyProfile, token)
  const tabs = [
    { key: "applications", label: "Applications", icon: FileText },
    { key: "saved", label: "Saved jobs", icon: Bookmark },
    { key: "profile", label: "Profile", icon: UserRound },
  ]
  const tab = tabs.find(item => item.key === params.get("tab"))?.key ?? "applications"
  const editing = tab === "profile"
  const submitted = new Set(applications.data?.map(item => item.job_id))

  function currentSection() {
    if (editing) {
      const account = user.data
      if (!account) return <LoadState name="profile" {...user} />
      return <ProfileEditor profile={account.profile} token={token}
        onSave={profile => user.setData({ ...account, profile })} />
    }
    if (tab === "saved") {
      if (!saved.data) return <LoadState name="saved jobs" {...saved} />
      return <SavedJobs jobs={saved.data} token={token}
        onRemove={id => saved.setData(previous => previous?.filter(job => job.id !== id))} />
    }
    return (
      <>
        {feedback && <p role="status" className="mb-5 break-words text-sm text-primary">{feedback}</p>}
        {applications.data ? <ApplicationTracker items={applications.data} token={token}
          onRefresh={message => { setFeedback(message); applications.reload() }} />
          : <LoadState name="applications" {...applications} />}
      </>
    )
  }

  return (
    <div className="page-width pb-16 pt-24 sm:pt-28">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-4xl">My job search</h1>
        <Link to="/jobs" className="action px-3 sm:px-5"><Search size={17} /> Find jobs</Link>
      </div>
      <nav aria-label="Candidate dashboard" className="mb-7 mt-6 flex justify-between gap-2 border-b sm:mb-9 sm:justify-start sm:gap-9">
        {tabs.map(({ key, label, icon: Icon }) => (
          <Link key={key} aria-current={key === tab ? "page" : undefined} to={key === "applications" ? "/dashboard" : `?tab=${key}`}
            onClick={() => setFeedback("")}
            className="flex items-center gap-2 border-b-2 border-transparent py-4 text-sm font-medium text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-primary">
            <Icon size={17} className="hidden sm:block" /> {label}
            {key === "saved" && saved.data && saved.data.length > 0 && <span className="rounded-md bg-muted px-1.5 text-xs leading-5 text-foreground">{saved.data.length}</span>}
          </Link>
        ))}
      </nav>
      <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10">
        <div className="min-w-0">{currentSection()}</div>
        <aside className="min-w-0 space-y-5">
          {user.data ? <ProfileProgress profile={user.data.profile} editing={editing} /> : !editing && <LoadState name="profile" {...user} />}
          {tab === "applications" && applications.data && saved.data && (
            <Deadlines jobs={saved.data.filter(job => !submitted.has(job.id))} />
          )}
        </aside>
      </div>
    </div>
  )
}
