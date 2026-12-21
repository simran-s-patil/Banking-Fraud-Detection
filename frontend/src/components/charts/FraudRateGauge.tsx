/**
 * FraudRateGauge
 * Visual gauge showing fraud_rate from the metrics endpoint.
 * Uses a half-donut SVG arc — no library dependency needed.
 */
interface Props {
  rate: number  // 0–100
}

function polarToCartesian(
  cx: number, cy: number, r: number, angleDeg: number,
) {
  const rad = ((angleDeg - 90) * Math.PI) / 180
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
}

function describeArc(
  cx: number, cy: number, r: number, startAngle: number, endAngle: number,
) {
  const s   = polarToCartesian(cx, cy, r, startAngle)
  const e   = polarToCartesian(cx, cy, r, endAngle)
  const lg  = endAngle - startAngle > 180 ? 1 : 0
  return `M ${s.x} ${s.y} A ${r} ${r} 0 ${lg} 1 ${e.x} ${e.y}`
}

export default function FraudRateGauge({ rate }: Props) {
  const clamped   = Math.min(100, Math.max(0, rate))
  const startAngle = -130
  const endAngle   = 130
  const sweep      = endAngle - startAngle
  const fillEnd    = startAngle + (clamped / 100) * sweep

  const color =
    clamped >= 10 ? '#EF4444'
    : clamped >= 5  ? '#F59E0B'
    :                 '#10B981'

  const cx = 100, cy = 100, r = 72

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 200 160" className="w-full max-w-[200px]">
        {/* Track */}
        <path
          d={describeArc(cx, cy, r, startAngle, endAngle)}
          fill="none"
          stroke="#1e293b"
          strokeWidth="14"
          strokeLinecap="round"
        />
        {/* Fill */}
        <path
          d={describeArc(cx, cy, r, startAngle, clamped > 0 ? fillEnd : startAngle + 0.01)}
          fill="none"
          stroke={color}
          strokeWidth="14"
          strokeLinecap="round"
        />
        {/* Centre label */}
        <text
          x={cx} y={cy - 4}
          textAnchor="middle"
          fill="white"
          fontSize="22"
          fontWeight="700"
          fontFamily="Inter, sans-serif"
        >
          {clamped.toFixed(2)}%
        </text>
        <text
          x={cx} y={cy + 16}
          textAnchor="middle"
          fill="#94a3b8"
          fontSize="10"
          fontFamily="Inter, sans-serif"
        >
          Fraud Rate
        </text>
        {/* Scale labels */}
        <text x="22" y="140" fill="#475569" fontSize="9" fontFamily="Inter, sans-serif">0%</text>
        <text x="166" y="140" fill="#475569" fontSize="9" fontFamily="Inter, sans-serif">100%</text>
      </svg>

      {/* Legend */}
      <div className="flex gap-4 text-xs mt-1">
        {[
          { label: 'Low (<5%)',   color: '#10B981' },
          { label: 'Med (5–10%)', color: '#F59E0B' },
          { label: 'High (>10%)', color: '#EF4444' },
        ].map(({ label, color }) => (
          <div key={label} className="flex items-center gap-1 text-slate-500">
            <span className="w-2 h-2 rounded-full inline-block" style={{ background: color }} />
            {label}
          </div>
        ))}
      </div>
    </div>
  )
}
