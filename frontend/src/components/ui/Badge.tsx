type BadgeVariant =
  | 'fraudulent'
  | 'legitimate'
  | 'not_scored'
  | 'high'
  | 'medium'
  | 'low'
  | 'open'
  | 'under_review'
  | 'confirmed_fraud'
  | 'false_positive'
  | 'closed'
  | 'pending'
  | 'in_progress'
  | 'resolved'
  | 'inconclusive'
  | 'success'
  | 'failed'
  | 'reversed'
  | 'active'
  | 'dormant'
  | 'frozen'
  | 'default'

const styles: Record<BadgeVariant, { pill: string; dot: string }> = {
  fraudulent:      { pill: 'bg-risk-criticalBg text-risk-critical border-risk-criticalBorder', dot: 'bg-risk-critical' },
  legitimate:      { pill: 'bg-risk-clearBg text-risk-clear border-risk-clearBorder',          dot: 'bg-risk-clear' },
  not_scored:      { pill: 'bg-sentinel-well text-sentinel-textSecondary border-sentinel-borderStrong', dot: 'bg-slate-400' },
  high:            { pill: 'bg-risk-criticalBg text-risk-critical border-risk-criticalBorder', dot: 'bg-risk-critical' },
  medium:          { pill: 'bg-risk-warningBg text-risk-warning border-risk-warningBorder',    dot: 'bg-risk-warning' },
  low:             { pill: 'bg-risk-infoBg text-risk-info border-risk-infoBorder',             dot: 'bg-risk-info' },
  open:            { pill: 'bg-risk-infoBg text-risk-info border-risk-infoBorder',             dot: 'bg-risk-info' },
  under_review:    { pill: 'bg-risk-warningBg text-risk-warning border-risk-warningBorder',    dot: 'bg-risk-warning' },
  confirmed_fraud: { pill: 'bg-risk-criticalBg text-risk-critical border-risk-criticalBorder', dot: 'bg-risk-critical' },
  false_positive:  { pill: 'bg-sentinel-well text-sentinel-textSecondary border-sentinel-borderStrong', dot: 'bg-slate-400' },
  closed:          { pill: 'bg-sentinel-well text-sentinel-textMuted border-sentinel-borderDefault',    dot: 'bg-slate-400' },
  pending:         { pill: 'bg-risk-warningBg text-risk-warning border-risk-warningBorder',    dot: 'bg-risk-warning' },
  in_progress:     { pill: 'bg-risk-infoBg text-risk-info border-risk-infoBorder',             dot: 'bg-risk-info' },
  resolved:        { pill: 'bg-risk-clearBg text-risk-clear border-risk-clearBorder',          dot: 'bg-risk-clear' },
  inconclusive:    { pill: 'bg-sentinel-well text-sentinel-textSecondary border-sentinel-borderStrong', dot: 'bg-slate-400' },
  success:         { pill: 'bg-risk-clearBg text-risk-clear border-risk-clearBorder',          dot: 'bg-risk-clear' },
  failed:          { pill: 'bg-risk-criticalBg text-risk-critical border-risk-criticalBorder', dot: 'bg-risk-critical' },
  reversed:        { pill: 'bg-risk-warningBg text-risk-warning border-risk-warningBorder',    dot: 'bg-risk-warning' },
  active:          { pill: 'bg-risk-clearBg text-risk-clear border-risk-clearBorder',          dot: 'bg-risk-clear' },
  dormant:         { pill: 'bg-risk-warningBg text-risk-warning border-risk-warningBorder',    dot: 'bg-risk-warning' },
  frozen:          { pill: 'bg-risk-criticalBg text-risk-critical border-risk-criticalBorder', dot: 'bg-risk-critical' },
  default:         { pill: 'bg-sentinel-well text-sentinel-textSecondary border-sentinel-borderStrong', dot: 'bg-slate-400' },
}

function toVariant(value: string): BadgeVariant {
  const normalized = value.toLowerCase().replace(/ /g, '_') as BadgeVariant
  return normalized in styles ? normalized : 'default'
}

interface BadgeProps {
  value: string
  className?: string
}

export default function Badge({ value, className = '' }: BadgeProps) {
  const variant = toVariant(value)
  const { pill, dot } = styles[variant]
  return (
    <span
      className={`
        inline-flex items-center gap-1.5 h-5 px-2 rounded-full
        text-[11px] font-semibold uppercase tracking-wide border whitespace-nowrap
        ${pill} ${className}
      `}
    >
      <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${dot}`} aria-hidden="true" />
      {value.replace(/_/g, ' ')}
    </span>
  )
}
