import { useEffect, useState } from "react"
import { jobsApi, type JobListItem, type JobQuery } from "@/api/jobs"

type Results = { items: JobListItem[]; total: number }

export function useJobs(query: JobQuery) {
  const [results, setResults] = useState<Results | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setResults(null)
    setError(false)
    jobsApi.search(query, controller.signal)
      .then(data => { if (!controller.signal.aborted) setResults(data) })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [query, attempt])
  return { results, error, retry: () => setAttempt(n => n + 1) }
}
