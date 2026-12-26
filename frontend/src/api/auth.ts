import { apiFetch, API_URL } from "./client"

export interface User {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: "candidate" | "employer" | "admin";
  is_active: boolean;
  created_at: string;
}

export interface Token {
  access_token: string;
  token_type: string;
}

export type Credentials = { email: string; password: string }
export type Registration = Credentials & Pick<User, "first_name" | "last_name"> & {
  role: "candidate" | "employer"
}

export const authApi = {
  register(data: Registration): Promise<User> {
    return apiFetch("/auth/register", { method: "POST", body: JSON.stringify(data) })
  },

  login({ email, password }: Credentials): Promise<Token> {
    return apiFetch("/auth/login", {
      method: "POST",
      credentials: "include",
      body: new URLSearchParams({ username: email, password }),
    })
  },

  refresh(): Promise<Token> {
    return apiFetch("/auth/refresh", { method: "POST", credentials: "include" })
  },

  logout(): Promise<void> {
    return apiFetch("/auth/logout", { method: "POST", credentials: "include" })
  },

  oauthSession(): Promise<Token> {
    return apiFetch("/auth/oauth/session", { method: "POST", credentials: "include" })
  },

  getMe(token: string): Promise<User> {
    return apiFetch("/auth/me", {}, token)
  },

  getOAuthUrl(provider: "google" | "github", role: string = "candidate"): string {
    return `${API_URL}/auth/oauth/${provider}/authorize?role=${encodeURIComponent(role)}`;
  },
};
