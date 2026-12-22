/**
 * Interactive SVG Ego-Network Visualization for Sentinel Transaction Network Intelligence.
 * Supports zoom, pan, staggered multi-ring node layout, crisp pill labels,
 * and node/edge inspection.
 */
import { useMemo, useRef, useState } from 'react'
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react'
import type { GraphEdge, GraphNode } from '../../api/graph'

interface Props {
  nodes:           GraphNode[]
  edges:           GraphEdge[]
  onSelectAccount: (accountNumber: number) => void
}

const WIDTH = 820
const HEIGHT = 520
const CX = WIDTH / 2
const CY = HEIGHT / 2

export default function NetworkGraphCanvas({ nodes, edges, onSelectAccount }: Props) {
  const [hoveredEdge, setHoveredEdge] = useState<GraphEdge | null>(null)
  const [hoveredNode, setHoveredNode] = useState<GraphNode | null>(null)
  const [inspectedNode, setInspectedNode] = useState<GraphNode | null>(null)

  // Pan & zoom state
  const [zoom, setZoom] = useState<number>(1)
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null)
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null)

  const positioned = useMemo(() => {
    const pos = new Map<string, { x: number; y: number }>()
    const center = nodes.find(n => n.is_center) ?? nodes[0]
    if (!center) return pos
    pos.set(center.id, { x: CX, y: CY })

    const directIds = new Set<string>()
    for (const e of edges) {
      if (e.source === center.id) directIds.add(e.target)
      if (e.target === center.id) directIds.add(e.source)
    }

    const ring1 = nodes.filter(n => n.id !== center.id && directIds.has(n.id))
    const ring2 = nodes.filter(n => n.id !== center.id && !directIds.has(n.id))

    const stagger = ring1.length > 14
    ring1.forEach((n, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, ring1.length) - Math.PI / 2
      const baseR = ring2.length > 0 ? 150 : 175
      const r = stagger ? (idx % 2 === 0 ? baseR - 22 : baseR + 36) : baseR
      pos.set(n.id, { x: CX + r * Math.cos(angle), y: CY + r * Math.sin(angle) })
    })

    ring2.forEach((n, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, ring2.length) - Math.PI / 3
      const r = idx % 2 === 0 ? 228 : 246
      pos.set(n.id, { x: CX + r * Math.cos(angle), y: CY + r * Math.sin(angle) })
    })

    return pos
  }, [nodes, edges])

  if (nodes.length === 0) {
    return (
      <div className="flex items-center justify-center h-[360px] bg-sentinel-well rounded-lg border border-dashed border-sentinel-borderStrong text-xs text-sentinel-textSecondary">
        Select or search an account number to render its transaction relationship graph.
      </div>
    )
  }

  function handleWheel(e: React.WheelEvent<SVGSVGElement>) {
    e.preventDefault()
    const factor = e.deltaY < 0 ? 1.12 : 0.89
    setZoom(z => Math.min(3.5, Math.max(0.55, Number((z * factor).toFixed(2)))))
  }

  function handlePointerDown(e: React.PointerEvent<SVGSVGElement>) {
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY }
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y }
    setIsDragging(true)
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!isDragging || !dragStartRef.current) return
    const dx = e.clientX - dragStartRef.current.x
    const dy = e.clientY - dragStartRef.current.y
    setPan({ x: dragStartRef.current.panX + dx, y: dragStartRef.current.panY + dy })
  }

  function handlePointerUp() {
    setIsDragging(false)
    dragStartRef.current = null
  }

  function wasClick(e: React.MouseEvent): boolean {
    if (!pointerDownPosRef.current) return true
    const dx = e.clientX - pointerDownPosRef.current.x
    const dy = e.clientY - pointerDownPosRef.current.y
    return Math.hypot(dx, dy) < 5
  }

  function resetView() {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  const activeNode = hoveredNode ?? inspectedNode

  return (
    <div className="space-y-2">
      <div className="relative rounded-lg border border-sentinel-borderDefault bg-sentinel-well overflow-hidden">
        {/* Zoom / Pan Controls */}
        <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1 bg-white/95 border border-sentinel-borderDefault rounded-md px-1.5 py-1 shadow-sm">
          <button
            type="button"
            title="Zoom in"
            onClick={() => setZoom(z => Math.min(3.5, Number((z * 1.2).toFixed(2))))}
            className="p-1 rounded hover:bg-sentinel-well text-sentinel-textPrimary"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono text-sentinel-textSecondary px-1 min-w-[40px] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            title="Zoom out"
            onClick={() => setZoom(z => Math.max(0.55, Number((z * 0.83).toFixed(2))))}
            className="p-1 rounded hover:bg-sentinel-well text-sentinel-textPrimary"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Reset zoom and pan"
            onClick={resetView}
            className="p-1 rounded hover:bg-sentinel-well text-sentinel-textSecondary"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className={`w-full h-[460px] select-none ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
        >
          <defs>
            <marker id="arrow-normal" markerWidth="8" markerHeight="6" refX="20" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" fill="#64748B" />
            </marker>
            <marker id="arrow-flagged" markerWidth="8" markerHeight="6" refX="20" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" fill="#D32F2F" />
            </marker>
            <marker id="arrow-merchant" markerWidth="8" markerHeight="6" refX="20" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" fill="#ED6C02" />
            </marker>
          </defs>

          <g transform={`translate(${CX + pan.x}, ${CY + pan.y}) scale(${zoom}) translate(${-CX}, ${-CY})`}>
            {/* Edges */}
            {edges.map(edge => {
              const p1 = positioned.get(edge.source)
              const p2 = positioned.get(edge.target)
              if (!p1 || !p2) return null
              const isFlagged = edge.flagged_count > 0
              const isMerchant = edge.edge_type === 'MERCHANT_PAYMENT'
              const stroke = isFlagged ? '#D32F2F' : isMerchant ? '#ED6C02' : '#64748B'
              const marker = isFlagged
                ? 'url(#arrow-flagged)'
                : isMerchant
                  ? 'url(#arrow-merchant)'
                  : 'url(#arrow-normal)'
              const width = Math.min(4.5, 1.2 + Math.log10(Math.max(1, edge.tx_count)) * 1.8)
              const isRelated =
                activeNode !== null &&
                (edge.source === activeNode.id || edge.target === activeNode.id)
              return (
                <line
                  key={`${edge.source}->${edge.target}`}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={stroke}
                  strokeWidth={isRelated ? width + 1 : width}
                  strokeOpacity={activeNode ? (isRelated ? 0.95 : 0.2) : isFlagged ? 0.9 : 0.55}
                  strokeDasharray={isMerchant ? '4 3' : undefined}
                  markerEnd={marker}
                  className="cursor-pointer transition-opacity"
                  onMouseEnter={() => setHoveredEdge(edge)}
                  onMouseLeave={() => setHoveredEdge(null)}
                />
              )
            })}

            {/* Nodes */}
            {nodes.map(node => {
              const pt = positioned.get(node.id)
              if (!pt) return null
              const isFlagged = node.flagged_tx_count > 0
              const isSelected = inspectedNode?.id === node.id
              const fill = node.is_center
                ? '#102A43'
                : isFlagged
                  ? '#D32F2F'
                  : node.node_type === 'ACCOUNT'
                    ? '#1769AA'
                    : node.node_type === 'EXTERNAL_UPI'
                      ? '#0288D1'
                      : '#ED6C02'
              const radius = node.is_center ? 19 : 13
              const shortLabel = node.node_type === 'ACCOUNT'
                ? `…${node.label.slice(-4)}`
                : node.label.length > 13
                  ? `${node.label.slice(0, 12)}…`
                  : node.label
              const labelAbove = !node.is_center && pt.y < CY - 25
              const labelY = labelAbove ? -(radius + 8) : radius + 14
              const pillWidth = Math.max(40, shortLabel.length * 6.3 + 8)

              return (
                <g
                  key={node.id}
                  transform={`translate(${pt.x}, ${pt.y})`}
                  className="cursor-pointer"
                  onClick={e => {
                    e.stopPropagation()
                    if (!wasClick(e)) return
                    setInspectedNode(node)
                    if (node.node_type === 'ACCOUNT' && node.account_number) {
                      onSelectAccount(node.account_number)
                    }
                  }}
                  onMouseEnter={() => setHoveredNode(node)}
                  onMouseLeave={() => setHoveredNode(null)}
                >
                  {isFlagged && (
                    <circle r={radius + 5} fill="#FEECEB" stroke="#FCA5A5" strokeWidth="1.5" />
                  )}
                  {isSelected && (
                    <circle r={radius + 7} fill="none" stroke="#102A43" strokeWidth="1.75" strokeDasharray="3 2" />
                  )}
                  <circle r={radius} fill={fill} stroke="#FFFFFF" strokeWidth="2" />
                  <g className="pointer-events-none">
                    <rect
                      x={-pillWidth / 2}
                      y={labelY - 10}
                      width={pillWidth}
                      height={14}
                      rx={3}
                      fill="rgba(255, 255, 255, 0.92)"
                      stroke="rgba(203, 213, 225, 0.85)"
                      strokeWidth="0.75"
                    />
                    <text
                      y={labelY}
                      textAnchor="middle"
                      fill="#102A43"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight={node.is_center ? '700' : '500'}
                    >
                      {shortLabel}
                    </text>
                  </g>
                </g>
              )
            })}
          </g>
        </svg>

        {/* Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-white border-t border-sentinel-borderDefault text-[11px] text-sentinel-textSecondary">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#102A43]" /> Center Account
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#1769AA]" /> Bank Account (click to focus)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#0288D1]" /> External UPI
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#ED6C02]" /> Merchant
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#D32F2F]" /> ML-Flagged Node/Edge
            </span>
          </div>
          <span className="text-[10px] text-sentinel-textMuted">
            Scroll to zoom · Drag to pan · Click node to inspect
          </span>
        </div>
      </div>

      {/* Hover / Inspected Node Telemetry Bar */}
      <div className="min-h-8 px-3 py-1.5 rounded bg-white border border-sentinel-borderDefault text-xs text-sentinel-textSecondary flex flex-wrap items-center justify-between gap-2">
        {hoveredEdge ? (
          <span>
            <strong className="font-mono text-sentinel-textPrimary">{hoveredEdge.source}</strong> →{' '}
            <strong className="font-mono text-sentinel-textPrimary">{hoveredEdge.target}</strong> ·{' '}
            {hoveredEdge.edge_type} · <strong>{hoveredEdge.tx_count}</strong> txns ·{' '}
            <strong className="font-mono">₹{hoveredEdge.total_amount.toLocaleString('en-IN')}</strong>
            {hoveredEdge.flagged_count > 0 && (
              <span className="ml-2 text-risk-critical font-semibold">
                ({hoveredEdge.flagged_count} flagged)
              </span>
            )}
          </span>
        ) : activeNode ? (
          <div className="flex flex-wrap items-center justify-between w-full gap-2">
            <span>
              <strong className="font-mono text-sentinel-textPrimary">{activeNode.label}</strong>{' '}
              <span className="px-1.5 py-0.5 rounded bg-sentinel-well border border-sentinel-borderDefault text-[10px] font-medium text-sentinel-textPrimary">
                {activeNode.node_type}
              </span>{' '}
              · ID <span className="font-mono">{activeNode.id}</span> · In:{' '}
              <strong>{activeNode.in_degree}</strong> · Out: <strong>{activeNode.out_degree}</strong>
              {activeNode.flagged_tx_count > 0 && (
                <span className="ml-2 text-risk-critical font-semibold">
                  ({activeNode.flagged_tx_count} flagged txns)
                </span>
              )}
            </span>
            {activeNode.node_type === 'ACCOUNT' && activeNode.account_number && !activeNode.is_center && (
              <button
                type="button"
                onClick={() => onSelectAccount(activeNode.account_number!)}
                className="text-xs text-sentinel-primary hover:underline font-medium"
              >
                Focus Ego-Network →
              </button>
            )}
          </div>
        ) : (
          <span>Hover a node or directed edge for telemetry; click any internal account node to focus its ego-network.</span>
        )}
      </div>
    </div>
  )
}
