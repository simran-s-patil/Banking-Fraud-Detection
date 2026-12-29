import { isResponseStaff } from '../../response/access'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { Spinner } from '../ui/Spinner'

export default function ProtectedRoute() {
  const { user, isLoading, logout } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="min-h-screen bg-navy-900 flex flex-col items-center justify-center gap-3 text-slate-400">
        <Spinner size="lg" />
        <p className="text-xs font-medium">Verifying session…</p>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (!isResponseStaff(user.role)) {
    return <main className="p-8" role="alert">Staff access required.
      <button className="btn-secondary ml-3" onClick={() => void logout()}>Sign out</button>
    </main>
  }
  return <Outlet />
}
