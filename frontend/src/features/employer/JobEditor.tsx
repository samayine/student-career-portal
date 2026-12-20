import { useState } from "react"
import { jobsApi, type Company, type Job, type JobType, type PostingFields } from "@/api/jobs"
import { jobTypes } from "@/features/jobs/presentation"

const field = "mt-2 block w-full min-w-0 rounded-xl border bg-background px-3 py-3 text-sm font-normal"

function localDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}

interface Props {
  job?: Job
  company: Company
  token: string
  onSaved: (job: Job) => void
  onCancel: () => void
}

export default function JobEditor({ job, company, token, onSaved, onCancel }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const originalDate = job?.deadline ? localDate(new Date(job.deadline)) : ""

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const text = (key: string) => String(data.get(key) ?? "").trim()
    const date = text("deadline")
    const fields: PostingFields = {
      title: text("title"),
      description: text("description"),
      requirements: text("requirements") || null,
      location: text("location") || null,
      job_type: text("job_type") as JobType,
      is_remote: data.has("is_remote"),
      salary_min: text("salary_min") ? Number(text("salary_min")) : null,
      salary_max: text("salary_max") ? Number(text("salary_max")) : null,
      // Editing unrelated fields must preserve the original deadline's exact time.
      deadline: date === originalDate ? job?.deadline ?? null
        : date ? new Date(`${date}T23:59:59.999`).toISOString() : null,
    }
    if (fields.salary_min != null && fields.salary_max != null && fields.salary_min > fields.salary_max) {
      setError("Maximum salary must be at least the minimum salary.")
      return
    }
    setError("")
    setBusy(true)
    try {
      if (job) {
        const changes = Object.fromEntries(Object.entries(fields).filter(([key, value]) =>
          job[key as keyof PostingFields] !== value
        ))
        onSaved(await jobsApi.update(job.id, changes, token))
      } else {
        onSaved(await jobsApi.create({ ...fields, company_id: company.id }, token))
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not save your posting. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl">
      <p className="mb-2 text-sm font-medium text-primary">{company.name}</p>
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">{job ? "Edit posting" : "Post a job"}</h1>
      <fieldset disabled={busy} className="min-w-0 space-y-5 rounded-2xl border bg-card p-5 text-sm font-medium sm:p-7">
        <label className="block">Job title
          <input name="title" required minLength={3} maxLength={255} defaultValue={job?.title}
            className={field} placeholder="e.g. Junior product designer" />
        </label>
        <div className="grid gap-5 sm:grid-cols-2">
          <label>Job type
            <select name="job_type" defaultValue={job?.job_type ?? "full_time"} className={field}>
              {Object.entries(jobTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label>Location
            <input name="location" maxLength={255} defaultValue={job?.location ?? ""} className={field} placeholder="City or region" />
          </label>
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="is_remote" defaultChecked={job?.is_remote} className="size-4 accent-primary" />
          Remote position
        </label>
        <label className="block">Description
          <textarea name="description" required minLength={10} defaultValue={job?.description} rows={5} className={field}
            placeholder="What will the person do on your team?" />
        </label>
        <label className="block">Requirements
          <textarea name="requirements" defaultValue={job?.requirements ?? ""} rows={3} className={field}
            placeholder="Relevant skills, experience or coursework" />
        </label>
        <div className="grid gap-5 sm:grid-cols-2">
          <label>Minimum salary (USD/year)
            <input name="salary_min" type="number" min={0} max={2147483647} defaultValue={job?.salary_min ?? ""} className={field} />
          </label>
          <label>Maximum salary (USD/year)
            <input name="salary_max" type="number" min={0} max={2147483647} defaultValue={job?.salary_max ?? ""} className={field} />
          </label>
        </div>
        <label className="block">Application deadline
          <input name="deadline" type="date" min={job ? undefined : localDate(new Date())} defaultValue={originalDate} className={field} aria-describedby="deadline-help" />
        </label>
        <p id="deadline-help" className="text-xs font-normal text-muted-foreground">
          New deadlines end at 11:59 PM in your local time. Leave blank for no deadline.
        </p>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <div className="flex justify-end gap-5 border-t pt-5">
          <button type="button" className="quiet-link" onClick={onCancel}>Cancel</button>
          <button type="submit" className="action">{busy ? "Saving…" : job ? "Save changes" : "Publish job"}</button>
        </div>
      </fieldset>
    </form>
  )
}
