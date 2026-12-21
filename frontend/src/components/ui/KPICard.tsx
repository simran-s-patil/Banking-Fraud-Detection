interface KPICardProps {
  title:    string
  value:    string | number
  subtitle?: string
  icon:     React.ReactNode
  color?:   'emerald' | 'red' | 'amber' | 'sky' | 'slate'
  loading?: boolean
}

const iconColorMap = {
  emerald: 'text-risk-clear bg-risk-clearBg border-risk-clearBorder',
  red:     'text-risk-critical bg-risk-criticalBg border-risk-criticalBorder',
  amber:   'text-risk-warning bg-risk-warningBg border-risk-warningBorder',
  sky:     'text-sentinel-primary bg-sentinel-primaryTint border-sky-200',
  slate:   'text-sentinel-textSecondary bg-sentinel-well border-sentinel-borderDefault',
}

const bottomAccentMap = {
  emerald: 'border-b-2 border-b-risk-clear',
  red:     'border-b-2 border-b-risk-critical',
  amber:   'border-b-2 border-b-risk-warning',
  sky:     'border-b-2 border-b-sentinel-primary',
  slate:   'border-b-2 border-b-sentinel-borderStrong',
}

export default function KPICard({
  title,
  value,
  subtitle,
  icon,
  color = 'sky',
  loading = false,
}: KPICardProps) {
  return (
    <div className={`card p-4 flex items-start gap-3.5 ${bottomAccentMap[color]}`}>
      <div className={`flex-shrink-0 p-2 rounded border ${iconColorMap[color]}`}>
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[11px] text-sentinel-textSecondary uppercase tracking-wider font-semibold truncate">
          {title}
        </p>
        {loading ? (
          <div className="mt-1.5 h-7 w-24 rounded bg-slate-200 animate-pulse" />
        ) : (
          <p className="mono-kpi mt-1">{value}</p>
        )}
        {subtitle && (
          <p className="text-xs text-sentinel-textSecondary mt-1 truncate">{subtitle}</p>
        )}
      </div>
    </div>
  )
}
