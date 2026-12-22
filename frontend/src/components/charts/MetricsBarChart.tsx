/**
 * MetricsBarChart
 * Horizontal bar showing the split of scored transactions.
 * Data: live from GET /api/v1/overview/metrics.
 */
import type { MetricsResponse } from '../../types/api'

interface Props {
  metrics: MetricsResponse
}

export default function MetricsBarChart({ metrics }: Props) {
  const total      = metrics.total_transactions || 1
  const fraudulent = metrics.fraudulent_transactions
  const legitimate = metrics.legitimate_transactions
  const notScored  = Math.max(0, total - fraudulent - legitimate)

  const pct = (n: number) => ((n / total) * 100).toFixed(1)

  const segments = [
    { label: 'Fraudulent', count: fraudulent, color: 'bg-red-500',     pct: pct(fraudulent) },
    { label: 'Legitimate', count: legitimate, color: 'bg-emerald-500', pct: pct(legitimate) },
    { label: 'Not Scored', count: notScored,  color: 'bg-slate-600',   pct: pct(notScored)  },
  ]

  return (
    <div className="space-y-3">
      {/* Stacked bar */}
      <div className="flex h-3 rounded-full overflow-hidden gap-0.5">
        {segments.filter(s => s.count > 0).map(s => (
          <div
            key={s.label}
            className={`${s.color} transition-all duration-500`}
            style={{ width: `${s.pct}%` }}
            title={`${s.label}: ${s.count.toLocaleString()} (${s.pct}%)`}
          />
        ))}
      </div>

      {/* Legend rows */}
      <div className="space-y-2">
        {segments.map(s => (
          <div key={s.label} className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-sm flex-shrink-0 ${s.color}`} />
              <span className="text-slate-400">{s.label}</span>
            </div>
            <div className="flex items-center gap-3 tabular-nums">
              <span className="text-slate-300 font-medium">{s.count.toLocaleString()}</span>
              <span className="text-slate-600 w-10 text-right">{s.pct}%</span>
            </div>
          </div>
        ))}
        <div className="pt-1 border-t border-slate-700/50 flex justify-between text-xs">
          <span className="text-slate-500">Total</span>
          <span className="text-white font-semibold tabular-nums">
            {metrics.total_transactions.toLocaleString()}
          </span>
        </div>
      </div>
    </div>
  )
}
