import type { ReactNode } from 'react'
import { X } from 'lucide-react'

interface SlideOverDrawerProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
}

export default function SlideOverDrawer({
  open,
  onClose,
  title,
  subtitle,
  children,
}: SlideOverDrawerProps) {
  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <div
        className="fixed inset-0 bg-sentinel-navRoot/65 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 w-full max-w-[380px] h-full bg-white border-l border-sentinel-borderStrong shadow-modal flex flex-col animate-fade-in">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-sentinel-borderDefault">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-sentinel-textPrimary truncate">{title}</h2>
            {subtitle && (
              <p className="text-xs text-sentinel-textSecondary mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="p-1 rounded text-sentinel-textSecondary hover:text-sentinel-textPrimary hover:bg-sentinel-well"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">
          {children}
        </div>
      </aside>
    </div>
  )
}
