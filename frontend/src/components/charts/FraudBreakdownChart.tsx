/**
 * FraudBreakdownChart
 * Donut chart: Fraudulent / Legitimate / Not-Scored counts.
 * Data source: GET /api/v1/overview/metrics (live).
 * NOT_SCORED is derived: total_transactions − fraudulent − legitimate.
 */
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'
import type { MetricsResponse } from '../../types/api'

interface Props {
  metrics: MetricsResponse
}

const SLICES = [
  { key: 'Fraudulent',  color: '#EF4444' },
  { key: 'Legitimate',  color: '#10B981' },
  { key: 'Not Scored',  color: '#475569' },
]

interface TooltipPayload {
  name: string
  value: number
  payload: { pct: string }
}

function CustomTooltip({
  active,
  payload,
}: {
  active?: boolean
  payload?: TooltipPayload[]
}) {
  if (!active || !payload?.length) return null
  const { name, value, payload: p } = payload[0]
  return (
    <div className="bg-navy-700 border border-slate-600 rounded-lg px-3 py-2 text-xs shadow-xl">
      <p className="font-semibold text-white">{name}</p>
      <p className="text-slate-300">{value.toLocaleString()} transactions</p>
      <p className="text-slate-400">{p.pct}% of total</p>
    </div>
  )
}

export default function FraudBreakdownChart({ metrics }: Props) {
  const fraudulent = metrics.fraudulent_transactions
  const legitimate = metrics.legitimate_transactions
  const notScored  = Math.max(
    0,
    metrics.total_transactions - fraudulent - legitimate,
  )
  const total = metrics.total_transactions || 1

  const data = [
    { name: 'Fraudulent', value: fraudulent, pct: ((fraudulent / total) * 100).toFixed(1) },
    { name: 'Legitimate', value: legitimate, pct: ((legitimate / total) * 100).toFixed(1) },
    { name: 'Not Scored', value: notScored,  pct: ((notScored  / total) * 100).toFixed(1) },
  ].filter(d => d.value > 0)

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-xs text-slate-500">
        No transaction data to display
      </div>
    )
  }

  return (
    <ResponsiveContainer width="100%" height={260}>
      <PieChart>
        <Pie
          data={data}
          cx="50%"
          cy="50%"
          innerRadius={68}
          outerRadius={100}
          paddingAngle={3}
          dataKey="value"
          strokeWidth={0}
        >
          {data.map((entry) => (
            <Cell
              key={entry.name}
              fill={SLICES.find(s => s.key === entry.name)?.color ?? '#64748b'}
              opacity={0.9}
            />
          ))}
        </Pie>
        <Tooltip content={<CustomTooltip />} />
        <Legend
          iconType="circle"
          iconSize={8}
          formatter={(value: string) => (
            <span className="text-xs text-slate-300">{value}</span>
          )}
        />
      </PieChart>
    </ResponsiveContainer>
  )
}
