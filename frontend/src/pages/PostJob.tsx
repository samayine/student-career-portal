import { useState, useEffect } from "react"
import { useNavigate } from "react-router-dom"
import { useAuth } from "@/contexts/AuthContext"
import { companiesApi, uploadsApi, type Company } from "@/api/jobs"
import { ApiError } from "@/api/client"
import JobEditor from "@/features/employer/JobEditor"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Building2 } from "lucide-react"

function CreateCompanyForm({ onCreated }: { onCreated: (c: Company) => void }) {
  const { token } = useAuth()
  const [form, setForm] = useState({
    name: "", description: "", website: "", location: "", industry: "",
  })
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState("")

  const handle = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((p) => ({ ...p, [e.target.name]: e.target.value }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token) return
    setIsLoading(true)
    setError("")
    try {
      let logo_url = null;
      if (logoFile) {
        const { url } = await uploadsApi.upload(logoFile, token)
        logo_url = url;
      }
      const company = await companiesApi.create(
        { ...form, logo_url },
        token
      )
      onCreated(company)
    } catch (err: any) {
      setError(err.message || "Failed to create company")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="bg-card border rounded-2xl p-8 max-w-xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2.5 bg-blue-100 dark:bg-blue-900/30 rounded-xl">
          <Building2 className="w-5 h-5 text-blue-600" />
        </div>
        <div>
          <h2 className="text-xl font-bold">Create your company profile</h2>
          <p className="text-sm text-muted-foreground">Set up your company before posting jobs</p>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-xl bg-destructive/10 text-destructive text-sm">{error}</div>
      )}

      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="logo">Company Logo</Label>
          <input 
            id="logo"
            type="file" 
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
            className="w-full text-sm file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 dark:file:bg-blue-900/40 dark:file:text-blue-300 dark:hover:file:bg-blue-900/60"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="name">Company Name *</Label>
          <Input id="name" name="name" required value={form.name} onChange={handle} placeholder="Acme Corp" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="industry">Industry</Label>
          <Input id="industry" name="industry" value={form.industry} onChange={handle} placeholder="Technology, Finance, Healthcare..." />
        </div>
        <div className="space-y-2">
          <Label htmlFor="location">Location</Label>
          <Input id="location" name="location" value={form.location} onChange={handle} placeholder="San Francisco, CA" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="website">Website</Label>
          <Input id="website" name="website" type="url" value={form.website} onChange={handle} placeholder="https://acme.com" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="description">About the Company</Label>
          <textarea
            id="description"
            name="description"
            value={form.description}
            onChange={handle}
            rows={3}
            placeholder="Tell candidates about your company..."
            className="w-full px-3 py-2.5 rounded-xl border bg-background text-sm resize-none focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder:text-muted-foreground"
          />
        </div>
        <Button type="submit" className="w-full" disabled={isLoading}>
          {isLoading ? "Creating..." : "Create Company Profile"}
        </Button>
      </form>
    </div>
  )
}

export default function PostJob() {
  const { token } = useAuth()
  const navigate = useNavigate()
  const [company, setCompany] = useState<Company | null>()
  const [error, setError] = useState("")

  useEffect(() => {
    if (!token) return
    let active = true
    companiesApi.getMyCompany(token)
      .then(result => { if (active) setCompany(result) })
      .catch(error => {
        if (!active) return
        if (error instanceof ApiError && error.status === 404) setCompany(null)
        else setError("Could not load your company. Reload to try again.")
      })
    return () => { active = false }
  }, [token])

  return (
    <div className="page-width pb-16 pt-28">
      {error ? <p role="alert">{error}</p>
        : company === undefined || !token ? <p role="status">Loading company…</p>
        : company ? (
          <JobEditor company={company} token={token}
            onCancel={() => navigate("/dashboard")}
            onSaved={job => navigate(`/employer/jobs/${job.id}`, { replace: true })} />
        ) : <CreateCompanyForm onCreated={setCompany} />}
    </div>
  )
}
