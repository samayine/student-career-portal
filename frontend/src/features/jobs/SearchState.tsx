interface Props {
  error: boolean
  retry: () => void
  loading: boolean
  reset?: () => void
}

export function SearchState({ error, retry, loading, reset }: Props) {
  if (loading && !error) return (
    <div role="status" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <span className="sr-only">Loading jobs…</span>
      {[1, 2, 3].map(n => <div key={n} className="h-44 animate-pulse rounded-2xl border bg-card" />)}
    </div>
  )
  return (
    <div role="status" className="rounded-2xl border bg-card p-10 text-center">
      <h2 className="text-lg font-medium">{error ? "We couldn’t load jobs." : reset ? "No jobs match your filters." : "No open positions right now."}</h2>
      {(error || reset) && (
        <button className="mt-4 text-sm font-semibold text-primary underline underline-offset-4" onClick={error ? retry : reset}>
          {error ? "Try again" : "Show all jobs"}
        </button>
      )}
    </div>
  )
}
