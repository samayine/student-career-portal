import { createContext, useContext } from "react"
import type { User, Registration, Credentials } from "@/api/auth"

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (data: Credentials) => Promise<void>;
  loginWithToken: (token: string) => Promise<void>;
  register: (data: Registration) => Promise<void>;
  logout: () => void;
  refreshSession: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
