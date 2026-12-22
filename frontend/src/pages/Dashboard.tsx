import { useAuth } from "@/contexts/AuthContext"
import EmployerDashboard from "@/features/employer/EmployerDashboard"
import StudentDashboard from "@/features/student/StudentDashboard"

export default function Dashboard() {
  const { user, token } = useAuth()
  if (!user || !token) return null
  return user.role === "student"
    ? <StudentDashboard key={user.id} token={token} />
    : <EmployerDashboard token={token} />
}
