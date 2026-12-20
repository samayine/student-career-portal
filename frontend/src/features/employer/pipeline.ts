import type { ApplicationStatus, JobListItem, PostingState, StageCounts } from "@/api/jobs"

export const stages = [
  { key: "applied", label: "Applied", dot: "bg-status-applied" },
  { key: "reviewed", label: "Reviewed", dot: "bg-status-reviewed" },
  { key: "shortlisted", label: "Shortlisted", dot: "bg-status-shortlisted" },
  { key: "accepted", label: "Accepted", dot: "bg-status-accepted" },
  { key: "rejected", label: "Rejected", dot: "bg-status-rejected" },
] as const satisfies ReadonlyArray<{ key: ApplicationStatus; label: string; dot: string }>

export function totalApplications(counts: StageCounts) {
  return stages.reduce((sum, { key }) => sum + counts[key], 0)
}

export function postingState(job: JobListItem): PostingState {
  if (job.status !== "active") return job.status
  return job.deadline && Date.parse(job.deadline) <= Date.now() ? "expired" : "open"
}
