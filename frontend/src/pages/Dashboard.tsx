import { useAuth } from "@/contexts/AuthContext"
import EmployerDashboard from "@/features/employer/EmployerDashboard"
import CandidateDashboard from "@/features/candidate/CandidateDashboard"

export default function Dashboard() {
  const { user, token } = useAuth()
  if (!user || !token) return null
  return user.role === "candidate"
    ? <CandidateDashboard key={user.id} token={token} />
    : <EmployerDashboard token={token} />
}
