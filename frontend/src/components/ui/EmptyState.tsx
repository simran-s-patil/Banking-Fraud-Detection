import type { ReactNode } from 'react'

interface EmptyStateProps {
  icon?:    ReactNode
  title:    string
  message:  string
  action?:  ReactNode
  variant?: 'info' | 'warning' | 'unavailable'
}

export default function EmptyState({
  icon,
  title,
  message,
  action,
  variant = 'info',
}: EmptyStateProps) {
  const colors = {
    info:        'border-sentinel-borderStrong bg-sentinel-well',
    warning:     'border-risk-warningBorder bg-risk-warningBg/50',
    unavailable: 'border-sentinel-borderDefault bg-sentinel-well',
  }

  return (
    <div
      className={`
        flex flex-col items-center justify-center
        rounded-lg border border-dashed
        p-8 text-center
        ${colors[variant]}
      `}
    >
      {icon && (
        <div className="mb-3 text-sentinel-textMuted">{icon}</div>
      )}
      <h3 className="text-sm font-semibold text-sentinel-textPrimary mb-1">{title}</h3>
      <p className="text-xs text-sentinel-textSecondary max-w-sm">{message}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
