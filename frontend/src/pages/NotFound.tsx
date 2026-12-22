import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center h-full text-center py-20">
      <p className="text-6xl font-bold text-navy-600 mb-4">404</p>
      <h2 className="text-lg font-semibold text-sentinel-textPrimary mb-2">Page not found</h2>
      <p className="text-sm text-slate-500 mb-6">
        The page you're looking for doesn't exist.
      </p>
      <Link to="/" className="btn-primary">
        Back to Dashboard
      </Link>
    </div>
  )
}
