import { AlertTriangle, WifiOff } from 'lucide-react'

interface ApiErrorProps {
  message?: string
  type?: 'error' | 'unavailable'
}

export default function ApiError({
  message = 'Something went wrong.',
  type = 'error',
}: ApiErrorProps) {
  if (type === 'unavailable') {
    return (
      <div
        role="status"
        className="flex items-start gap-3 p-3.5 rounded-lg bg-risk-warningBg border border-risk-warningBorder text-risk-warning"
      >
        <WifiOff className="w-4 h-4 mt-0.5 flex-shrink-0" />
        <div>
          <p className="text-xs font-semibold">Route not yet connected</p>
          <p className="text-xs text-amber-800 mt-0.5">{message}</p>
        </div>
      </div>
    )
  }

  return (
    <div
      role="alert"
      className="flex items-start gap-3 p-3.5 rounded-lg bg-risk-criticalBg border border-risk-criticalBorder text-risk-critical"
    >
      <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
      <div>
        <p className="text-xs font-semibold">Error</p>
        <p className="text-xs text-red-800 mt-0.5">{message}</p>
      </div>
    </div>
  )
}
