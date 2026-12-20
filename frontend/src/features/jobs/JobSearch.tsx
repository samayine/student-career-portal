import { MapPin, Search } from "lucide-react"
import { useNavigate } from "react-router-dom"

export function JobSearch({ filters = new URLSearchParams() }: { filters?: URLSearchParams }) {
  const navigate = useNavigate()
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const params = new URLSearchParams(filters)
    params.delete("page")
    for (const key of ["keyword", "location"]) {
      const value = String(form.get(key) ?? "").trim()
      if (value) params.set(key, value)
      else params.delete(key)
    }
    navigate({ pathname: "/jobs", search: params.toString() })
  }

  return (
    <form role="search" key={JSON.stringify([filters.get("keyword"), filters.get("location")])} onSubmit={submit}
      className="relative grid gap-1 rounded-2xl border border-white/15 bg-card p-2 shadow-xl sm:grid-cols-[1.35fr_1fr_auto] sm:items-center">
      {[
        { name: "keyword", label: "Job title, company or keyword", Icon: Search },
        { name: "location", label: "City or region", Icon: MapPin },
      ].map(({ name, label, Icon }) => (
        <label key={name} className="flex min-w-0 items-center gap-3 rounded-lg px-3 focus-within:ring-2 focus-within:ring-primary">
          <Icon size={19} className="shrink-0 text-muted-foreground" />
          <input type="search" name={name} aria-label={label} defaultValue={filters.get(name) ?? ""}
            placeholder={label} className="h-11 w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
        </label>
      ))}
      <button className="action h-12">Search jobs</button>
    </form>
  )
}
