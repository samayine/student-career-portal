import { apiFetch, API_URL, request } from "./client"
import type { User } from "./auth"

// ─── Types ─────────────────────────────────────────────────────────────────

export type JobType = "full_time" | "part_time" | "internship" | "contract";
export type JobStatus = "active" | "closed" | "draft";
export type ApplicationStatus =
  | "applied"
  | "reviewed"
  | "shortlisted"
  | "rejected"
  | "accepted";

export type StudentStatus = ApplicationStatus | "withdrawn"

export interface Company {
  id: string;
  name: string;
  description: string | null;
  website: string | null;
  logo_url: string | null;
  location: string | null;
  industry: string | null;
  owner_id: string;
  created_at: string;
}

export interface JobListItem {
  id: string;
  title: string;
  location: string | null;
  is_remote: boolean;
  job_type: JobType;
  salary_min: number | null;
  salary_max: number | null;
  status: JobStatus;
  deadline: string | null;
  company: Company;
  application_count: number;
  created_at: string;
}

export interface Job extends JobListItem {
  description: string;
  requirements: string | null;
  has_applied: boolean;
  application_status: StudentStatus | null;
  is_saved: boolean;
  posted_by: string;
  updated_at: string;
}

export type PostingFields = Pick<Job,
  "title" | "description" | "requirements" | "location" | "is_remote" |
  "job_type" | "salary_min" | "salary_max" | "deadline"
>
export type JobCreate = Pick<PostingFields, "title" | "description" | "job_type" | "is_remote">
  & Partial<PostingFields> & { company_id: string }
export type JobUpdate = Partial<PostingFields> & { status?: JobStatus }
export type PostingState = "open" | "closed" | "expired" | "draft"
export type StageCounts = Record<ApplicationStatus, number>

export interface HiringSummary {
  postings: number
  open_postings: number
  last_seven_days: number
  stages: StageCounts
}

export interface CandidatePage {
  items: ApplicationWithStudent[]
  total: number
  stages: StageCounts
}

export interface CandidateQuery {
  q: string
  stage: ApplicationStatus | ""
  sort: "newest" | "oldest" | "name"
  limit: number
  skip: number
}

export interface Application<S extends StudentStatus = ApplicationStatus> {
  id: string;
  status: S;
  cover_letter: string | null;
  resume_url: string | null;
  job_id: string;
  student_id: string;
  applied_at: string;
  updated_at: string;
}

export interface ApplicationWithJob extends Application<StudentStatus> {
  job: JobListItem
  can_withdraw: boolean
  changes: { status: StudentStatus; changed_at: string | null }[]
}

export interface ApplicationWithStudent extends Application {
  student: User;
}

export interface JobQuery {
  keyword?: string
  location?: string
  job_type?: JobType
  is_remote?: boolean
  posted_by_me?: boolean
  posting_state?: PostingState
  skip?: number
  limit?: number
  sort?: "newest" | "salary" | "applicants"
}

function queryString(params: JobQuery | CandidateQuery) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value))
  }
  return query.toString()
}

export const jobsApi = {
  hiringSummary(token: string, signal?: AbortSignal): Promise<HiringSummary> {
    return apiFetch("/me/hiring-summary", { signal }, token)
  },

  async search(params: JobQuery, signal?: AbortSignal, token?: string) {
    const query = queryString(params)
    const response = await request(`/jobs?${query}`, { signal }, token)
    const items: JobListItem[] = await response.json()
    return { items, total: Number(response.headers.get("X-Total-Count") ?? items.length) }
  },

  async list(params: JobQuery = {}, token?: string): Promise<JobListItem[]> {
    return (await jobsApi.search(params, undefined, token)).items
  },

  get(id: string, token?: string | null): Promise<Job> {
    return apiFetch(`/jobs/${id}`, {}, token)
  },

  create(data: JobCreate, token: string): Promise<Job> {
    return apiFetch("/jobs", { method: "POST", body: JSON.stringify(data) }, token);
  },

  update(id: string, data: JobUpdate, token: string): Promise<Job> {
    return apiFetch(`/jobs/${id}`, { method: "PUT", body: JSON.stringify(data) }, token);
  },

  close(id: string, token: string): Promise<void> {
    return apiFetch(`/jobs/${id}`, { method: "DELETE" }, token);
  },
};

// ─── Uploads API ───────────────────────────────────────────────────────────

export const uploadsApi = {
  upload(file: File, token: string): Promise<{ url: string }> {
    const formData = new FormData();
    formData.append("file", file);

    return apiFetch("/upload", { method: "POST", body: formData }, token)
  },

  async downloadResume(url: string, token: string) {
    if (!/^\/uploads\/[a-f0-9-]{36}\.pdf$/.test(url)) throw new Error("Invalid résumé reference")
    const response = await request(url.replace("/uploads/", "/resumes/"), {}, token)
    return response.blob()
  },
}

export function logoUrl(url: string) {
  return url.startsWith("/uploads/") ? API_URL + url.replace("/uploads/", "/logos/") : url
}

// ─── Companies API ─────────────────────────────────────────────────────────

export const companiesApi = {
  list(): Promise<Company[]> {
    return apiFetch("/companies");
  },

  getMyCompany(token: string): Promise<Company> {
    return apiFetch("/companies/me", {}, token);
  },

  create(
    data: Omit<Company, "id" | "owner_id" | "created_at">,
    token: string
  ): Promise<Company> {
    return apiFetch("/companies", { method: "POST", body: JSON.stringify(data) }, token);
  },
};

// ─── Applications API ──────────────────────────────────────────────────────

export const applicationsApi = {
  apply(
    jobId: string,
    data: { cover_letter?: string; resume_url?: string | null },
    token: string
  ): Promise<Application> {
    return apiFetch(`/jobs/${jobId}/apply`, { method: "POST", body: JSON.stringify(data) }, token);
  },

  pipeline(jobId: string, params: CandidateQuery, token: string, signal: AbortSignal): Promise<CandidatePage> {
    return apiFetch(`/jobs/${jobId}/pipeline?${queryString(params)}`, { signal }, token)
  },

  listForJob(jobId: string, token: string): Promise<ApplicationWithStudent[]> {
    return apiFetch(`/jobs/${jobId}/applications`, {}, token);
  },

  getMyApplications(token: string, signal?: AbortSignal): Promise<ApplicationWithJob[]> {
    return apiFetch("/me/applications", { signal }, token)
  },

  withdraw(application: ApplicationWithJob, token: string): Promise<Application<"withdrawn">> {
    return apiFetch(`/applications/${application.id}/withdraw`, {
      method: "POST", body: JSON.stringify({ expected_status: application.status }),
    }, token)
  },

  updateStatus(
    applicationId: string,
    status: ApplicationStatus,
    token: string,
    expectedStatus?: ApplicationStatus
  ): Promise<Application> {
    return apiFetch(
      `/applications/${applicationId}/status`,
      { method: "PATCH", body: JSON.stringify({ status, expected_status: expectedStatus }) },
      token
    );
  },
};

// ─── Saved Jobs API ────────────────────────────────────────────────────────

export const savedJobsApi = {
  save(jobId: string, token: string): Promise<void> {
    return apiFetch(`/jobs/${jobId}/save`, { method: "POST" }, token);
  },

  unsave(jobId: string, token: string): Promise<void> {
    return apiFetch(`/jobs/${jobId}/save`, { method: "DELETE" }, token);
  },

  list(token: string, signal?: AbortSignal): Promise<JobListItem[]> {
    return apiFetch("/me/saved-jobs", { signal }, token)
  },
};
