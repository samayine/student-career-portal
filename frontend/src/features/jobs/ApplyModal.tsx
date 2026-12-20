import { useEffect, useRef, useState } from "react"
import { Upload } from "lucide-react"
import { usersApi } from "@/api/users"
import { useAuth } from "@/contexts/AuthContext"

export function ApplyModal({
  error,
  jobTitle,
  companyName,
  onClose,
  onSubmit,
  isLoading,
}: {
  error: string
  jobTitle: string
  companyName: string
  onClose: () => void
  onSubmit: (coverLetter: string, resumeFile: File | null, defaultResumeUrl?: string | null) => void
  isLoading: boolean
}) {
  const [coverLetter, setCoverLetter] = useState("")
  const [resumeFile, setResumeFile] = useState<File | null>(null)
  const [defaultResumeUrl, setDefaultResumeUrl] = useState<string | null>(null)
  const [useDefaultResume, setUseDefaultResume] = useState(false)
  const { token } = useAuth()

  useEffect(() => {
    if (token) {
      usersApi.getMyProfile(token).then((user) => {
        if (user.profile?.default_resume_url) {
          setDefaultResumeUrl(user.profile.default_resume_url)
        }
      }).catch(() => {})
    }
  }, [token])

  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  return (
    <dialog ref={dialog} aria-labelledby="apply-title" className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border bg-card p-6 text-foreground backdrop:bg-black/70"
      onCancel={event => { event.preventDefault(); if (!isLoading) onClose() }}>
      <div>
        <h2 id="apply-title" className="text-xl font-semibold">Apply for {jobTitle}</h2>
        <p className="text-sm text-muted-foreground">{companyName}</p>
        <div className="space-y-5 mt-6">
          {/* Resume */}
          <div>
            <label className="block text-label-md font-semibold text-foreground mb-2">
              Resume (PDF) <span className="text-status-rejected">*</span>
            </label>

            {defaultResumeUrl && (
              <div className="mb-3 p-3 border border-border/20 rounded-xl bg-[hsl(var(--surface-lowest))]">
                <label className="flex items-center gap-2 cursor-pointer text-body-sm font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={useDefaultResume}
                    onChange={(e) => setUseDefaultResume(e.target.checked)}
                    className="w-4 h-4 rounded border-border accent-primary"
                  />
                  Use my default profile resume
                </label>
              </div>
            )}

            {!useDefaultResume && (
              <label className="flex items-center gap-3 px-4 py-3 rounded-xl focus-within:ring-2 border border-dashed border-border/30 bg-[hsl(var(--surface-lowest))] cursor-pointer hover:border-primary/40 transition-colors">
                <Upload className="w-5 h-5 text-muted-foreground" />
                <span className="text-body-sm text-muted-foreground">
                  {resumeFile ? resumeFile.name : "Choose a PDF file..."}
                </span>
                <input
                  type="file"
                  accept=".pdf"
                  onChange={(e) => setResumeFile(e.target.files?.[0] || null)}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          {/* Cover Letter */}
          <div>
            <label htmlFor="cover-letter" className="block text-label-md font-semibold text-foreground mb-2">
              Cover Letter <span className="text-muted-foreground font-normal">(optional)</span>
            </label>
            <textarea id="cover-letter"
              value={coverLetter}
              onChange={(e) => setCoverLetter(e.target.value)}
              placeholder="Tell the employer why you're a great fit for this role..."
              className="w-full h-40 px-4 py-3 rounded-xl border border-border/20 bg-[hsl(var(--surface-lowest))] text-body-sm text-foreground resize-none focus:outline-none focus:ring-2 focus:ring-primary/40 placeholder:text-muted-foreground/50 transition-all"
            />
          </div>
        </div>

        {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
        <div className="flex flex-col-reverse sm:flex-row gap-3 mt-8">
          <button
            type="button"
            className="sm:w-1/3 px-4 py-2.5 rounded-xl text-label-md font-semibold bg-muted hover:bg-accent text-foreground border border-border/20 transition-colors"
            onClick={onClose}
            disabled={isLoading}
          >
            Cancel
          </button>
          <button
            type="button"
            className="sm:w-2/3 px-4 py-2.5 rounded-xl text-label-md font-semibold bg-primary-container hover:bg-primary-container/90 text-white transition-colors disabled:opacity-50 shadow-sm"
            onClick={() => onSubmit(coverLetter, useDefaultResume ? null : resumeFile, useDefaultResume ? defaultResumeUrl : undefined)}
            disabled={isLoading || (!resumeFile && !useDefaultResume)}
          >
            {isLoading ? "Submitting Application..." : "Submit Application"}
          </button>
        </div>
      </div>
    </dialog>
  )
}
