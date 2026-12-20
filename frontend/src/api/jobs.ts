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
  is_saved: boolean;
  posted_by: string;
  updated_at: string;
}

export interface JobCreate {
  title: string;
  description: string;
  requirements?: string;
  location?: string;
  is_remote: boolean;
  job_type: JobType;
  salary_min?: number;
  salary_max?: number;
  deadline?: string;
  company_id: string;
}

export interface Application {
  id: string;
  status: ApplicationStatus;
  cover_letter: string | null;
  resume_url: string | null;
  job_id: string;
  student_id: string;
  applied_at: string;
  updated_at: string;
}

export interface ApplicationWithJob extends Application {
  job: JobListItem;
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
  skip?: number
  limit?: number
  sort?: "newest" | "salary" | "applicants"
}

export const jobsApi = {
  async search(params: JobQuery, signal?: AbortSignal, token?: string) {
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") query.set(key, String(value))
    }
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

  update(id: string, data: Partial<JobCreate> & { status?: JobStatus }, token: string): Promise<Job> {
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

  listForJob(jobId: string, token: string): Promise<ApplicationWithStudent[]> {
    return apiFetch(`/jobs/${jobId}/applications`, {}, token);
  },

  getMyApplications(token: string): Promise<ApplicationWithJob[]> {
    return apiFetch("/me/applications", {}, token);
  },

  updateStatus(
    applicationId: string,
    status: ApplicationStatus,
    token: string
  ): Promise<Application> {
    return apiFetch(
      `/applications/${applicationId}/status`,
      { method: "PATCH", body: JSON.stringify({ status }) },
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

  list(token: string): Promise<JobListItem[]> {
    return apiFetch("/me/saved-jobs", {}, token);
  },
};
