import { apiFetch } from "./client"
import type { User } from "./auth"

export interface CandidateProfile {
  id: string;
  user_id: string;
  bio: string | null;
  education: string | null;
  skills: string | null;
  default_resume_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserWithProfile extends User {
  profile: CandidateProfile | null;
}

export interface ProfileUpdateData {
  bio?: string;
  education?: string;
  skills?: string;
  default_resume_url?: string | null;
}

export interface AccountUpdateData {
  first_name?: string;
  last_name?: string;
}

export const usersApi = {
  getMyProfile(token: string, signal?: AbortSignal): Promise<UserWithProfile> {
    return apiFetch("/users/me/profile", { signal }, token);
  },

  updateMyProfile(data: ProfileUpdateData, token: string): Promise<CandidateProfile> {
    return apiFetch(
      "/users/me/profile",
      {
        method: "PATCH",
        body: JSON.stringify(data),
      },
      token
    );
  },

  updateMyAccount(data: AccountUpdateData, token: string): Promise<User> {
    return apiFetch(
      "/users/me/account",
      {
        method: "PATCH",
        body: JSON.stringify(data),
      },
      token
    );
  },
};
