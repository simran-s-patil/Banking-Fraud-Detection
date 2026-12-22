import { useEffect, useState } from 'react'
import { AlertTriangle, BarChart3, Info, Layers, Sparkles } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardBody, CardHeader } from '../ui/Card'
import ApiError from '../ui/ApiError'
import { Spinner } from '../ui/Spinner'
import {
  fetchGlobalExplainability,
  fetchTransactionExplanation,
  type GlobalShapResponse,
  type ShapFeatureContribution,
  type TransactionExplainabilityResponse,
} from '../../api/explainability'

interface Props {
  transactionId: number
  refreshKey: string
}

function formatRawValue(val: string | number | boolean | null): string {
  if (val === null || val === undefined) return 'null'
  if (typeof val === 'number') {
    return Number.isInteger(val) ? String(val) : val.toFixed(4).replace(/\.?0+$/, '')
  }
  return String(val)
}

function formatSigned(val: number): string {
  const sign = val >= 0 ? '+' : ''
  return `${sign}${val.toFixed(4)}`
}

function buildTemplateSummary(data: TransactionExplainabilityResponse): string {
  const ml = data.ml_explanation
  if (!ml) return ''

  const positives = ml.top_features.filter(f => f.shap_value > 0).slice(0, 2)
  const negatives = ml.top_features.filter(f => f.shap_value < 0).slice(0, 2)

  const posText =
    positives.length > 0
      ? `Upward drivers: ${positives
          .map(f => `${f.feature}=${formatRawValue(f.raw_value)} (${formatSigned(f.shap_value)})`)
          .join(', ')}.`
      : 'No strong upward feature drivers.'

  const negText =
    negatives.length > 0
      ? `Downward drivers: ${negatives
          .map(f => `${f.feature}=${formatRawValue(f.raw_value)} (${formatSigned(f.shap_value)})`)
          .join(', ')}.`
      : ''

  const ledgerText = data.score_ledger
    ? ` Combined hybrid score ledger total is ${data.score_ledger.ledger_total.toFixed(4)} (${data.score_ledger.hybrid_risk_level ?? 'N/A'}).`
    : ''

  return `Starting from the model baseline of ${ml.base_value.toFixed(4)}, the ${ml.model_version} model produced a model score of ${ml.recalculated_score.toFixed(4)} (threshold ${ml.threshold.toFixed(2)}). ${posText} ${negText}${ledgerText}`.trim()
}

export default function TransactionExplainability({ transactionId, refreshKey }: Props) {
  const [localData, setLocalData] = useState<TransactionExplainabilityResponse | null>(null)
  const [localLoading, setLocalLoading] = useState(true)
  const [localError, setLocalError] = useState<string | null>(null)

  const [globalData, setGlobalData] = useState<GlobalShapResponse | null>(null)
  const [globalLoading, setGlobalLoading] = useState(true)
  const [globalError, setGlobalError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLocalLoading(true)
    setLocalError(null)
    fetchTransactionExplanation(transactionId)
      .then(res => {
        if (active) setLocalData(res)
      })
      .catch(err => {
        if (active) {
          setLocalError(err instanceof Error ? err.message : 'Explainability service unavailable.')
          setLocalData(null)
        }
      })
      .finally(() => {
        if (active) setLocalLoading(false)
      })
    return () => {
      active = false
    }
  }, [transactionId, refreshKey])

  useEffect(() => {
    let active = true
    setGlobalLoading(true)
    setGlobalError(null)
    fetchGlobalExplainability()
      .then(res => {
        if (active) setGlobalData(res)
      })
      .catch(err => {
        if (active) {
          setGlobalError(err instanceof Error ? err.message : 'Global importance unavailable.')
          setGlobalData(null)
        }
      })
      .finally(() => {
        if (active) setGlobalLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const ml = localData?.ml_explanation ?? null

  // Build waterfall rows: top 8 features + 1 "other features" bar
  const waterfallBars: Array<{
    label: string
    rawText: string
    delta: number
    start: number
    end: number
  }> = []

  if (ml) {
    let running = ml.base_value
    const ordered: ShapFeatureContribution[] = ml.top_features
    for (const item of ordered) {
      const next = running + item.shap_value
      waterfallBars.push({
        label: item.feature,
        rawText: formatRawValue(item.raw_value),
        delta: item.shap_value,
        start: Math.min(running, next),
        end: Math.max(running, next),
      })
      running = next
    }
    if (ml.other_features_count > 0) {
      const next = running + ml.other_features_sum
      waterfallBars.push({
        label: `other features (${ml.other_features_count})`,
        rawText: 'grouped',
        delta: ml.other_features_sum,
        start: Math.min(running, next),
        end: Math.max(running, next),
      })
    }
  }

  const minScale = ml
    ? Math.min(0, ml.base_value, ml.recalculated_score, ...waterfallBars.map(b => b.start))
    : 0
  const maxScale = ml
    ? Math.max(1, ml.base_value, ml.recalculated_score, ...waterfallBars.map(b => b.end))
    : 1
  const span = Math.max(1e-6, maxScale - minScale)

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="SHAP Model Explainability & Score Ledger"
          subtitle="TreeExplainer feature attributions and additive hybrid score breakdown"
        />
        <CardBody className="space-y-4">
          <div className="flex items-start gap-2 p-2.5 rounded-lg bg-sentinel-well border border-sentinel-borderDefault text-xs text-sentinel-textSecondary">
            <Info className="w-4 h-4 flex-shrink-0 text-sentinel-primary mt-0.5" />
            <span>
              Contributions describe the model, not causes of fraud. The model score is uncalibrated and is not a probability of fraud.
            </span>
          </div>

          {localLoading ? (
            <div className="flex items-center justify-center py-8">
              <Spinner />
            </div>
          ) : localError ? (
            <ApiError type="unavailable" message={localError} />
          ) : !localData ? (
            <ApiError type="unavailable" message="Explainability data is unavailable." />
          ) : localData.status === 'unscored' ? (
            <div className="p-3 rounded-lg bg-sentinel-well border border-sentinel-borderDefault text-xs text-sentinel-textSecondary">
              {localData.message ?? 'Transaction has not been scored yet.'}
            </div>
          ) : localData.status === 'unsupported' ? (
            <div className="p-3 rounded-lg bg-risk-warningBg border border-risk-warningBorder text-xs text-risk-warning">
              <span className="font-semibold">explanation unsupported</span>
              {localData.model_version ? ` for stored model "${localData.model_version}".` : '.'}
            </div>
          ) : (
            <>
              {localData.matches_stored === false && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3 rounded-lg bg-risk-warningBg border border-risk-warningBorder text-xs text-risk-warning"
                >
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold">Stored vs. recalculated model score mismatch</p>
                    <p>{localData.warning}</p>
                    <p className="font-mono">
                      Stored FraudScore: {localData.stored_score?.toFixed(4)} · Recalculated model score: {localData.recalculated_score?.toFixed(4)}
                    </p>
                  </div>
                </div>
              )}

              {ml && (
                <>
                  <div className="p-3 rounded-lg bg-sentinel-well border border-sentinel-borderDefault text-xs text-sentinel-textPrimary leading-relaxed">
                    <div className="flex items-center gap-1.5 font-semibold mb-1 text-sentinel-textPrimary">
                      <Sparkles className="w-3.5 h-3.5 text-sentinel-primary" />
                      Explanation Summary
                    </div>
                    <p className="text-sentinel-textSecondary">{buildTemplateSummary(localData)}</p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-2.5 rounded bg-sentinel-well border border-sentinel-borderDefault">
                      <p className="text-sentinel-textSecondary">Model baseline</p>
                      <p className="font-mono font-semibold text-sentinel-textPrimary mt-0.5">
                        {ml.base_value.toFixed(4)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded bg-sentinel-well border border-sentinel-borderDefault">
                      <p className="text-sentinel-textSecondary">Model score</p>
                      <p className="font-mono font-semibold text-sentinel-textPrimary mt-0.5">
                        {ml.recalculated_score.toFixed(4)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded bg-sentinel-well border border-sentinel-borderDefault">
                      <p className="text-sentinel-textSecondary">Stored FraudScore</p>
                      <p className="font-mono font-semibold text-sentinel-textPrimary mt-0.5">
                        {localData.stored_score !== null ? localData.stored_score.toFixed(4) : '—'}
                      </p>
                    </div>
                    <div className="p-2.5 rounded bg-sentinel-well border border-sentinel-borderDefault">
                      <p className="text-sentinel-textSecondary">Decision threshold</p>
                      <p className="font-mono font-semibold text-sentinel-textPrimary mt-0.5">
                        {ml.threshold.toFixed(2)}
                      </p>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-xs font-semibold text-sentinel-textPrimary">
                        Top 8 Feature Waterfall + Other Features
                      </h4>
                      <span className="text-[11px] font-mono text-sentinel-textSecondary">
                        {ml.base_value.toFixed(4)} + ΣSHAP = {ml.recalculated_score.toFixed(4)}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {waterfallBars.map(bar => {
                        const leftPct = ((bar.start - minScale) / span) * 100
                        const widthPct = Math.max(1.5, ((bar.end - bar.start) / span) * 100)
                        const isPos = bar.delta >= 0
                        return (
                          <div
                            key={bar.label}
                            className="grid grid-cols-12 items-center gap-2 text-xs py-1 border-b border-sentinel-borderSubtle last:border-b-0"
                          >
                            <div className="col-span-5 sm:col-span-4 truncate">
                              <span className="font-mono text-sentinel-textPrimary">{bar.label}</span>
                              <span className="ml-1.5 text-[11px] text-sentinel-textMuted font-mono">
                                ={bar.rawText}
                              </span>
                            </div>
                            <div className="col-span-5 sm:col-span-6 h-4 bg-sentinel-well rounded relative overflow-hidden border border-sentinel-borderSubtle">
                              <div
                                className={`absolute top-0.5 bottom-0.5 rounded-sm ${
                                  isPos ? 'bg-risk-critical' : 'bg-sentinel-primary'
                                }`}
                                style={{
                                  left: `${leftPct}%`,
                                  width: `${widthPct}%`,
                                }}
                              />
                            </div>
                            <div
                              className={`col-span-2 text-right font-mono tabular-nums font-medium ${
                                isPos ? 'text-risk-critical' : 'text-sentinel-primary'
                              }`}
                            >
                              {formatSigned(bar.delta)}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </>
              )}

              {localData.matches_stored === true && localData.score_ledger && (
                <div className="pt-2 border-t border-sentinel-borderDefault space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-sentinel-primary" />
                      <h4 className="text-xs font-semibold text-sentinel-textPrimary">
                        Hybrid Score Ledger
                      </h4>
                    </div>
                    <span className="text-xs font-mono font-semibold text-sentinel-textPrimary">
                      R = {localData.score_ledger.ledger_total.toFixed(4)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded bg-sentinel-well border border-sentinel-borderDefault space-y-1">
                      <p className="font-semibold text-sentinel-textPrimary">
                        ML Component (0.70 × model score)
                      </p>
                      <p className="font-mono text-sentinel-textSecondary">
                        0.70 × baseline: {localData.score_ledger.ml_base_contribution.toFixed(4)}
                      </p>
                      <p className="font-mono font-semibold text-sentinel-textPrimary">
                        Subtotal: {localData.score_ledger.ml_total_contribution.toFixed(4)}
                      </p>
                    </div>

                    <div className="p-3 rounded bg-sentinel-well border border-sentinel-borderDefault space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <p className="font-semibold text-sentinel-textPrimary">
                          B: rule overlay on signals the model already uses
                        </p>
                        {localData.score_ledger.behavioural_component.clamped && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-risk-warningBg text-risk-warning border border-risk-warningBorder">
                            clamped
                          </span>
                        )}
                      </div>
                      <p className="font-mono font-semibold text-sentinel-textPrimary">
                        0.15 × B = {localData.score_ledger.behavioural_component.total_contribution.toFixed(4)}
                      </p>
                      {localData.score_ledger.behavioural_component.rules.length === 0 ? (
                        <p className="text-sentinel-textMuted">No B rules fired.</p>
                      ) : (
                        <ul className="space-y-1 text-[11px] text-sentinel-textSecondary">
                          {localData.score_ledger.behavioural_component.rules.map(r => (
                            <li key={r.rule_id} className="flex justify-between gap-2">
                              <span className="truncate">{r.rule_id} (overlaps model)</span>
                              <span className="font-mono">+{r.weighted_contribution.toFixed(4)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="p-3 rounded bg-sentinel-well border border-sentinel-borderDefault space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <p className="font-semibold text-sentinel-textPrimary">
                          G: Graph Topology Rules (0.15 × G)
                        </p>
                        {localData.score_ledger.graph_component.clamped && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-risk-warningBg text-risk-warning border border-risk-warningBorder">
                            clamped
                          </span>
                        )}
                      </div>
                      <p className="font-mono font-semibold text-sentinel-textPrimary">
                        0.15 × G = {localData.score_ledger.graph_component.total_contribution.toFixed(4)}
                      </p>
                      {localData.score_ledger.graph_component.rules.length === 0 ? (
                        <p className="text-sentinel-textMuted">No G rules fired.</p>
                      ) : (
                        <ul className="space-y-1 text-[11px] text-sentinel-textSecondary">
                          {localData.score_ledger.graph_component.rules.map(r => (
                            <li key={r.rule_id} className="flex justify-between gap-2">
                              <span className="truncate">{r.rule_id}</span>
                              <span className="font-mono">+{r.weighted_contribution.toFixed(4)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Global Feature Importance (Mean |SHAP|)"
          subtitle={
            globalData
              ? `${globalData.model_version} · n=${globalData.sample_size} seeded validation rows (${globalData.date_range.start.slice(0, 10)} to ${globalData.date_range.end.slice(0, 10)})`
              : 'Precomputed validation-period feature importance'
          }
          action={<BarChart3 className="w-4 h-4 text-sentinel-textSecondary" />}
        />
        <CardBody>
          {globalLoading ? (
            <div className="flex items-center justify-center py-8">
              <Spinner />
            </div>
          ) : globalError ? (
            <ApiError type="unavailable" message={globalError} />
          ) : !globalData ? (
            <ApiError type="unavailable" message="Global importance artifact is unavailable." />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={globalData.features.slice(0, 10)}
                  layout="vertical"
                  margin={{ top: 4, right: 24, left: 16, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#486581' }} />
                  <YAxis
                    type="category"
                    dataKey="feature"
                    width={175}
                    tick={{ fontSize: 11, fill: '#102A43' }}
                  />
                  <Tooltip
                    formatter={(value: number) => [value.toFixed(5), 'Mean |SHAP|']}
                    contentStyle={{ fontSize: '12px' }}
                  />
                  <Bar dataKey="mean_abs_shap" fill="#1769AA" radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  )
}
