import { useState, type FormEvent } from "react"
import { Link } from "react-router-dom"
import { ArrowUpRight, CheckCircle2, Circle, Upload } from "lucide-react"
import { uploadsApi } from "@/api/jobs"
import { usersApi, type CandidateProfile, type ProfileUpdateData } from "@/api/users"
import ResumeDownload from "@/components/ResumeDownload"

const fields = [
  { key: "bio", label: "About me", hint: "What kind of work interests you?" },
  { key: "education", label: "Education", hint: "Degree, school and graduation year" },
  { key: "skills", label: "Skills", hint: "e.g. Python, SQL, data visualization" },
] as const

export function ProfileProgress({ profile, editing }: { profile: CandidateProfile | null; editing: boolean }) {
  const steps = [...fields, { key: "default_resume_url", label: "Default résumé" } as const]
  const complete = steps.filter(({ key }) => profile?.[key]?.trim()).length
  return (
    <section className="rounded-2xl border bg-card p-6">
      <h2 className="flex items-center justify-between gap-3 font-semibold">Profile completion
        <span className="text-sm text-primary">{complete} of {steps.length}</span>
      </h2>
      <div aria-hidden className="my-5 flex gap-1.5">
        {steps.map(({ key }, i) => <span key={key} className={`h-1.5 flex-1 rounded-full ${i < complete ? "bg-primary" : "bg-muted"}`} />)}
      </div>
      <ul className="space-y-3 text-sm">
        {steps.map(({ key, label }) => (
          <li key={key} className="flex items-center gap-3">
            {profile?.[key]?.trim() ? <CheckCircle2 aria-label="Complete" size={17} className="text-primary" />
              : <Circle aria-label="Incomplete" size={17} className="text-muted-foreground" />}
            {label}
          </li>
        ))}
      </ul>
      {!editing && <Link to="?tab=profile" className="mt-5 flex items-center justify-between border-t pt-4 text-sm font-medium text-primary">
        Edit profile <ArrowUpRight size={16} />
      </Link>}
    </section>
  )
}

export function ProfileEditor({ token, profile, onSave }: {
  token: string; profile: CandidateProfile | null; onSave: (profile: CandidateProfile) => void
}) {
  const [file, setFile] = useState<File | null>(null)
  const [remove, setRemove] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const resume = profile?.default_resume_url

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const changes: ProfileUpdateData = {}
    for (const { key } of fields) {
      const value = String(data.get(key) ?? "").trim()
      if (value !== (profile?.[key] ?? "")) changes[key] = value
    }
    setSaving(true)
    setMessage("")
    setError("")
    try {
      if (file) changes.default_resume_url = (await uploadsApi.upload(file, token)).url
      else if (remove) changes.default_resume_url = null
      const updated = await usersApi.updateMyProfile(changes, token)
      onSave(updated)
      setFile(null)
      setRemove(false)
      setMessage("Profile saved.")
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not save your profile. Try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save} onChange={() => { setMessage(""); setError("") }} className="rounded-2xl border bg-card p-5 sm:p-7">
      <h2 className="text-xl font-semibold">Candidate profile</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Keep your notes here for future applications. Your bio, education and skills stay private. Choose which résumé to share when you apply.</p>
      <fieldset key={profile?.updated_at} disabled={saving} className="mt-6 min-w-0 space-y-5 text-sm">
        {fields.map(({ key, label, hint }) => (
          <label key={key} className="block font-medium">{label}
            <textarea name={key} rows={key === "bio" ? 4 : 2} defaultValue={profile?.[key] ?? ""}
              placeholder={hint} className="mt-2 block w-full rounded-xl border bg-background p-3 font-normal" />
          </label>
        ))}
        <div>
          <h3 className="font-medium">Default résumé</h3>
          {resume && !file && <div className="flex flex-wrap items-center gap-x-5">
            <ResumeDownload url={resume} />
            <label className="flex items-center gap-2"><input type="checkbox" checked={remove}
              onChange={event => setRemove(event.target.checked)} /> Remove on save</label>
          </div>}
          <label className="mt-2 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed bg-background p-4 text-muted-foreground hover:border-primary focus-within:ring-2 focus-within:ring-primary">
            <Upload className="shrink-0" size={18} />
            <span className="min-w-0 break-words">{file?.name || (resume ? "Replace PDF" : "Upload a PDF")}</span>
            <input className="sr-only" type="file" aria-label="Résumé PDF" accept="application/pdf,.pdf"
              onChange={event => { setFile(event.target.files?.[0] ?? null); setRemove(false) }} />
          </label>
          <p className="mt-2 text-xs text-muted-foreground">Changes here leave submitted applications untouched.</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <button className="action disabled:opacity-60">{saving ? "Saving…" : "Save profile"}</button>
          {message && <p role="status" className="text-primary">{message}</p>}
          {error && <p role="alert" className="text-destructive">{error}</p>}
        </div>
      </fieldset>
    </form>
  )
}
