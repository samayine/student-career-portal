import { ChevronLeft, ChevronRight, Search } from "lucide-react"
import type { JobListItem } from "@/api/jobs"
import { postingState } from "./pipeline"

export function PostingBadge({ job }: { job: JobListItem }) {
  const state = postingState(job)
  const color = {
    open: "bg-primary/10 text-primary",
    draft: "bg-secondary/10 text-secondary",
    expired: "bg-status-reviewed/10 text-status-reviewed",
    closed: "bg-muted text-muted-foreground",
  }[state]
  return <span className={`inline-flex w-fit items-center gap-2 rounded-full px-3 py-1 text-xs font-medium capitalize ${color}`}>
    <span className="size-1.5 rounded-full bg-current" />{state}
  </span>
}

export function SearchField({ label, value, onChange }: {
  label: string; value: string; onChange: (value: string) => void
}) {
  return (
    <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border bg-background px-3 focus-within:ring-2 focus-within:ring-primary">
      <Search size={16} className="shrink-0 text-muted-foreground" />
      <input type="search" aria-label={label} placeholder={label} maxLength={200} value={value}
        className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        onChange={event => onChange(event.target.value)} />
    </label>
  )
}

export function Pagination({ total, offset, limit, onChange }: {
  total: number; offset: number; limit: number; onChange: (offset: number) => void
}) {
  if (total <= limit) return null
  return (
    <nav aria-label="Results" className="flex items-center justify-end gap-3 border-t px-5 py-4 text-sm">
      <span className="mr-auto tabular-nums text-muted-foreground">{offset + 1}–{Math.min(offset + limit, total)} of {total}</span>
      <button aria-label="Previous page" className="rounded-lg border p-2 disabled:opacity-40" disabled={!offset} onClick={() => onChange(offset - limit)}><ChevronLeft size={18} /></button>
      <button aria-label="Next page" className="rounded-lg border p-2 disabled:opacity-40" disabled={offset + limit >= total} onClick={() => onChange(offset + limit)}><ChevronRight size={18} /></button>
    </nav>
  )
}
