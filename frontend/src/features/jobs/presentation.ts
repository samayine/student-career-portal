import type { JobListItem, JobType } from "@/api/jobs"

export const jobTypes: Record<JobType, string> = {
  full_time: "Full-time",
  part_time: "Part-time",
  internship: "Internship",
  contract: "Contract",
}

export function salary({ salary_min: min, salary_max: max }: JobListItem) {
  const usd = (amount: number) => "$" + amount.toLocaleString("en-US")
  if (min != null && max != null) return `${usd(min)} – ${usd(max)}`
  if (min != null) return "From " + usd(min)
  return max != null ? "Up to " + usd(max) : null
}

export function accepting(job: JobListItem) {
  return job.status === "active" && (!job.deadline || Date.parse(job.deadline) > Date.now())
}

export function displayDate(date: string) {
  return new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}
