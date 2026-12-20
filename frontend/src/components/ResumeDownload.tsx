import { useState } from "react"
import { Download } from "lucide-react"
import { uploadsApi } from "@/api/jobs"
import { useAuth } from "@/contexts/AuthContext"

export default function ResumeDownload({ url }: { url: string }) {
  const { token } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function download() {
    if (!token) return
    setBusy(true)
    setError("")
    try {
      const blob = await uploadsApi.downloadResume(url, token)
      const link = document.createElement("a")
      link.href = URL.createObjectURL(blob)
      link.download = "resume.pdf"
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    } catch {
      setError("This résumé is unavailable. Try again or sign back in.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <button type="button" onClick={download} disabled={busy}
        className="inline-flex items-center gap-2 py-2 text-sm text-primary hover:underline">
        <Download size={16} /> {busy ? "Downloading…" : "Download résumé"}
      </button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  )
}
