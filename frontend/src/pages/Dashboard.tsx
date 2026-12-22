/**
 * Overview Dashboard — Restored to Stitch Screen ad08fe75537c4c638f1b2a620f1d4459
 *
 * Live data sources:
 *   GET /api/v1/health             → system status banner
 *   GET /api/v1/overview/metrics   → 5 KPI tiles & scoring split
 *   GET /api/v1/overview/analytics → 7/5 monthly trends, channel rail & risk distribution
 *   GET /api/v1/transactions       → Recent Transactions feed
 *   GET /api/v1/alerts             → Open Fraud Alerts queue
 *   GET /api/v1/scoring/models     → Available ML models
 *   POST /api/v1/scoring/run       → Controlled analyst-initiated batch scoring
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeftRight,
  ShieldAlert,
  TrendingUp,
  Users,
  AlertTriangle,
  RefreshCw,
  Loader2,
  Cpu,
  CheckCircle2,
  Square,
  Flag,
  ShieldCheck,
} from 'lucide-react'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'

import { useHealth } from '../hooks/useHealth'
import { useMetrics } from '../hooks/useMetrics'
import { fetchOverviewAnalytics, type OverviewAnalytics } from '../api/metrics'
import { fetchTransactions } from '../api/transactions'
import { fetchAlerts } from '../api/alerts'
import {
  fetchScoringModels,
  runBatchScoring,
  type ScoringModelInfo,
} from '../api/scoring'
import type { FraudAlert, Transaction } from '../types/api'

import ApiStatusBanner from '../components/ui/ApiStatusBanner'
import Badge from '../components/ui/Badge'
import ApiError from '../components/ui/ApiError'
import { Card, CardHeader, CardBody } from '../components/ui/Card'
import EmptyState from '../components/ui/EmptyState'
import { Spinner } from '../components/ui/Spinner'
import { SkeletonCard, SkeletonBar, SkeletonGauge } from '../components/ui/Skeleton'
import FraudRateGauge from '../components/charts/FraudRateGauge'

function MetricsErrorState({
  error,
  refetch,
  isFetching,
}: {
  error: Error | null
  refetch: () => void
  isFetching: boolean
}) {
  return (
    <div className="card p-6 flex flex-col items-center gap-3 text-center border-risk-criticalBorder bg-risk-criticalBg">
      <AlertTriangle className="w-8 h-8 text-risk-critical" />
      <div>
        <p className="text-sm font-semibold text-risk-critical">Could not load metrics</p>
        <p className="text-xs text-sentinel-textSecondary mt-1 max-w-sm">
          {error?.message ?? 'Failed to fetch overview metrics from the backend.'}
        </p>
      </div>
      <button
        onClick={() => refetch()}
        disabled={isFetching}
        className="btn-secondary text-xs"
      >
        {isFetching
          ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Retrying…</>
          : <><RefreshCw className="w-3.5 h-3.5" /> Retry</>
        }
      </button>
    </div>
  )
}

interface BatchProgress {
  completedBatches: number
  totalBatches:     number
  scoredCount:      number
  fraudulentCount:  number
  legitimateCount:  number
  alertsCreated:    number
  skippedCount:     number
  modelVersion:     string
  stoppedEarly:     boolean
}

export default function Dashboard() {
  const {
    data:       health,
    isLoading:  healthLoading,
    isError:    healthError,
    error:      healthErr,
    refetch:    healthRefetch,
    isFetching: healthFetching,
  } = useHealth()

  const {
    data:       metrics,
    isLoading:  metricsLoading,
    isError:    metricsError,
    error:      metricsErr,
    refetch:    metricsRefetch,
    isFetching: metricsFetching,
  } = useMetrics()

  const [analytics, setAnalytics] = useState<OverviewAnalytics | null>(null)
  const [recentTxns, setRecentTxns] = useState<Transaction[]>([])
  const [txnsLoading, setTxnsLoading] = useState(true)
  const [txnsError, setTxnsError] = useState<string | null>(null)

  const [openAlerts, setOpenAlerts] = useState<FraudAlert[]>([])
  const [alertsLoading, setAlertsLoading] = useState(true)
  const [alertsError, setAlertsError] = useState<string | null>(null)

  // Controlled Batch Scoring state
  const [models, setModels] = useState<ScoringModelInfo[]>([])
  const [selectedModel, setSelectedModel] = useState<string>('')
  const [batchSize, setBatchSize] = useState<number>(100)
  const [batchCount, setBatchCount] = useState<number>(1)
  const [autoCreateAlerts, setAutoCreateAlerts] = useState<boolean>(true)
  const [scoringRunning, setScoringRunning] = useState<boolean>(false)
  const [scoringError, setScoringError] = useState<string | null>(null)
  const [batchProgress, setBatchProgress] = useState<BatchProgress | null>(null)
  const stopRequestedRef = useRef<boolean>(false)
  const batchSectionRef = useRef<HTMLDivElement>(null)

  const loadAnalytics = useCallback(async () => {
    try {
      const res = await fetchOverviewAnalytics()
      setAnalytics(res)
    } catch {
      // Non-blocking fallback if analytics fails
    }
  }, [])

  const loadRecentTransactions = useCallback(async () => {
    setTxnsLoading(true)
    setTxnsError(null)
    try {
      const res = await fetchTransactions({ limit: 8, offset: 0 })
      setRecentTxns(res.transactions)
    } catch (err) {
      setTxnsError(err instanceof Error ? err.message : 'Failed to load recent transactions.')
    } finally {
      setTxnsLoading(false)
    }
  }, [])

  const loadOpenAlerts = useCallback(async () => {
    setAlertsLoading(true)
    setAlertsError(null)
    try {
      const res = await fetchAlerts({ review_status: 'OPEN', limit: 8, offset: 0 })
      setOpenAlerts(res.alerts)
    } catch (err) {
      setAlertsError(err instanceof Error ? err.message : 'Failed to load open fraud alerts.')
    } finally {
      setAlertsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadAnalytics()
    void loadRecentTransactions()
    void loadOpenAlerts()
    fetchScoringModels()
      .then(res => {
        setModels(res.models)
        setSelectedModel(res.default_model_key)
      })
      .catch(() => {})
  }, [loadAnalytics, loadRecentTransactions, loadOpenAlerts])

  async function handleRunControlledScoring(e: React.FormEvent) {
    e.preventDefault()
    if (scoringRunning) return
    stopRequestedRef.current = false
    setScoringRunning(true)
    setScoringError(null)

    const summary: BatchProgress = {
      completedBatches: 0,
      totalBatches:     batchCount,
      scoredCount:      0,
      fraudulentCount:  0,
      legitimateCount:  0,
      alertsCreated:    0,
      skippedCount:     0,
      modelVersion:     selectedModel || 'default',
      stoppedEarly:     false,
    }
    setBatchProgress({ ...summary })

    try {
      for (let i = 0; i < batchCount; i++) {
        if (stopRequestedRef.current) {
          summary.stoppedEarly = true
          break
        }
        const res = await runBatchScoring({
          model_key:          selectedModel || undefined,
          limit:              batchSize,
          rescore:            false,
          auto_create_alerts: autoCreateAlerts,
        })
        summary.completedBatches = i + 1
        summary.scoredCount += res.scored_count
        summary.fraudulentCount += res.fraudulent_count
        summary.legitimateCount += res.legitimate_count
        summary.alertsCreated += res.alerts_created
        summary.skippedCount += res.skipped.length
        summary.modelVersion = res.model_version
        setBatchProgress({ ...summary })

        if (res.scored_count === 0) break
      }
      await Promise.all([
        metricsRefetch(),
        loadAnalytics(),
        loadRecentTransactions(),
        loadOpenAlerts(),
      ])
    } catch (err) {
      setScoringError(err instanceof Error ? err.message : 'Batch scoring failed.')
    } finally {
      setScoringRunning(false)
    }
  }

  const lastUpdated = metrics
    ? new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      })
    : null

  const scoredTotal = metrics
    ? metrics.fraudulent_transactions + metrics.legitimate_transactions
    : 0
  const unscoredTotal = metrics
    ? Math.max(0, metrics.total_transactions - scoredTotal)
    : 0
  const coveragePct = metrics && metrics.total_transactions > 0
    ? (scoredTotal / metrics.total_transactions) * 100
    : 0

  const channelTotalCount = analytics
    ? analytics.channel_breakdown.reduce((acc, c) => acc + c.total_count, 0)
    : 0

  return (
    <div className="space-y-5 animate-fade-in">
      {/* ── Stitch Command & Action Bar ─────────────────────────────── */}
      <div className="bg-white border border-sentinel-borderDefault rounded-xl px-5 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-semibold text-sentinel-textPrimary tracking-tight">
              Overview
            </h2>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-risk-infoBg text-risk-info border border-risk-infoBorder font-mono text-[11px] font-medium">
              LIVE STREAM ACTIVE
            </span>
          </div>
          <p className="text-xs text-sentinel-textSecondary mt-0.5">
            Monitor enterprise transaction telemetry, ML scoring coverage, and emergent fraud vectors.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lastUpdated && (
            <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 font-mono text-[11px] text-sentinel-textSecondary bg-sentinel-well rounded border border-sentinel-borderDefault">
              <RefreshCw className={`w-3 h-3 text-sentinel-primary ${metricsFetching ? 'animate-spin' : ''}`} />
              <span>Updated {lastUpdated}</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              void metricsRefetch()
              void loadAnalytics()
              void loadRecentTransactions()
              void loadOpenAlerts()
            }}
            disabled={metricsFetching}
            className="btn-secondary text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${metricsFetching ? 'animate-spin' : ''}`} />
            Refresh Telemetry
          </button>
          <button
            type="button"
            onClick={() => batchSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
            className="btn-primary text-xs"
          >
            <Cpu className="w-3.5 h-3.5" />
            Batch Scoring
          </button>
        </div>
      </div>

      {/* ── System health banner ─────────────────────────────────────── */}
      <ApiStatusBanner
        health={health}
        isLoading={healthLoading}
        isError={healthError}
        error={healthErr as Error | null}
        refetch={healthRefetch}
        isFetching={healthFetching}
      />

      {/* ── 5 KPI Tiles (Stitch 5-column layout with bottom accent bar) ─ */}
      <section aria-label="Key performance indicators">
        {metricsLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {[1, 2, 3, 4, 5].map(i => <SkeletonCard key={i} />)}
          </div>
        ) : metricsError ? (
          <MetricsErrorState
            error={metricsErr as Error | null}
            refetch={metricsRefetch}
            isFetching={metricsFetching}
          />
        ) : metrics ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {/* Tile 1: Total Transactions */}
            <div className="bg-white border border-sentinel-borderDefault rounded-xl p-3.5 flex flex-col justify-between shadow-sm relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-sentinel-textSecondary">
                  Total Transactions
                </span>
                <div className="w-7 h-7 rounded bg-sentinel-primaryTint text-sentinel-primary flex items-center justify-center">
                  <ArrowLeftRight className="w-4 h-4" />
                </div>
              </div>
              <div className="my-2">
                <div className="mono-kpi text-sentinel-textPrimary">
                  {metrics.total_transactions.toLocaleString('en-IN')}
                </div>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-risk-infoBg border border-risk-infoBorder text-risk-info font-mono text-[10px] font-semibold">
                    {coveragePct.toFixed(1)}% scored
                  </span>
                  <span className="text-[11px] text-sentinel-textSecondary">
                    {scoredTotal.toLocaleString('en-IN')} rows
                  </span>
                </div>
              </div>
              <div className="pt-1.5 border-t border-sentinel-borderSubtle flex items-center justify-between text-[11px]">
                <span className="font-mono text-sentinel-textSecondary">
                  {unscoredTotal.toLocaleString('en-IN')} unscored
                </span>
                <Link to="/transactions" className="font-semibold text-sentinel-primary hover:underline">
                  View →
                </Link>
              </div>
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-sentinel-primary" />
            </div>

            {/* Tile 2: Fraudulent Transactions */}
            <div className="bg-white border border-sentinel-borderDefault rounded-xl p-3.5 flex flex-col justify-between shadow-sm relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-sentinel-textSecondary">
                  Flagged Fraudulent
                </span>
                <div className="w-7 h-7 rounded bg-risk-criticalBg text-risk-critical flex items-center justify-center">
                  <Flag className="w-4 h-4" />
                </div>
              </div>
              <div className="my-2">
                <div className="mono-kpi text-risk-critical">
                  {metrics.fraudulent_transactions.toLocaleString('en-IN')}
                </div>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-risk-criticalBg border border-risk-criticalBorder text-risk-critical font-mono text-[10px] font-semibold">
                    {metrics.fraud_rate.toFixed(2)}% rate
                  </span>
                  <span className="text-[11px] text-sentinel-textSecondary">of scored</span>
                </div>
              </div>
              <div className="pt-1.5 border-t border-sentinel-borderSubtle flex items-center justify-between text-[11px]">
                <span className="font-mono text-sentinel-textSecondary">
                  {metrics.legitimate_transactions.toLocaleString('en-IN')} legitimate
                </span>
                <Link to="/transactions?fraud_prediction=FRAUDULENT" className="font-semibold text-sentinel-primary hover:underline">
                  Inspect →
                </Link>
              </div>
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-risk-critical" />
            </div>

            {/* Tile 3: High Risk Transactions */}
            <div className="bg-white border border-sentinel-borderDefault rounded-xl p-3.5 flex flex-col justify-between shadow-sm relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-sentinel-textSecondary">
                  High Risk Tier
                </span>
                <div className="w-7 h-7 rounded bg-risk-warningBg text-risk-warning flex items-center justify-center">
                  <TrendingUp className="w-4 h-4" />
                </div>
              </div>
              <div className="my-2">
                <div className="mono-kpi text-sentinel-textPrimary">
                  {metrics.high_risk_transactions.toLocaleString('en-IN')}
                </div>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-risk-warningBg border border-risk-warningBorder text-risk-warning font-mono text-[10px] font-semibold">
                    RiskStatus = HIGH
                  </span>
                </div>
              </div>
              <div className="pt-1.5 border-t border-sentinel-borderSubtle flex items-center justify-between text-[11px]">
                <span className="font-mono text-sentinel-textSecondary">
                  Med: {analytics?.risk_distribution.MEDIUM ?? 0}
                </span>
                <Link to="/transactions?risk_status=HIGH" className="font-semibold text-sentinel-primary hover:underline">
                  Filter →
                </Link>
              </div>
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-risk-warning" />
            </div>

            {/* Tile 4: Open Fraud Alerts */}
            <div className="bg-white border border-sentinel-borderDefault rounded-xl p-3.5 flex flex-col justify-between shadow-sm relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-sentinel-textSecondary">
                  Open Fraud Alerts
                </span>
                <div className="w-7 h-7 rounded bg-risk-criticalBg text-risk-critical flex items-center justify-center">
                  <ShieldAlert className="w-4 h-4" />
                </div>
              </div>
              <div className="my-2">
                <div className="mono-kpi text-sentinel-textPrimary">
                  {metrics.open_alerts.toLocaleString('en-IN')}
                </div>
                <div className="flex items-center gap-1 mt-1">
                  <span className="px-1.5 py-0.5 rounded bg-risk-criticalBg text-risk-critical border border-risk-criticalBorder font-mono text-[10px] font-semibold">
                    {metrics.open_alerts} OPEN
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-risk-warningBg text-risk-warning border border-risk-warningBorder font-mono text-[10px] font-semibold">
                    {analytics?.alert_breakdown.UNDER_REVIEW ?? 0} REVIEW
                  </span>
                </div>
              </div>
              <div className="pt-1.5 border-t border-sentinel-borderSubtle flex items-center justify-between text-[11px]">
                <span className="font-mono text-sentinel-textSecondary">
                  Total alerts: {analytics?.alert_breakdown.total ?? metrics.open_alerts}
                </span>
                <Link to="/alerts" className="font-semibold text-sentinel-primary hover:underline">
                  Triage →
                </Link>
              </div>
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-risk-warning" />
            </div>

            {/* Tile 5: Total Customers */}
            <div className="bg-white border border-sentinel-borderDefault rounded-xl p-3.5 flex flex-col justify-between shadow-sm relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-sentinel-textSecondary">
                  Registered Customers
                </span>
                <div className="w-7 h-7 rounded bg-risk-clearBg text-risk-clear flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
              </div>
              <div className="my-2">
                <div className="mono-kpi text-sentinel-textPrimary">
                  {metrics.total_customers.toLocaleString('en-IN')}
                </div>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-risk-clearBg border border-risk-clearBorder text-risk-clear font-mono text-[10px] font-semibold">
                    <ShieldCheck className="w-3 h-3" /> Active Base
                  </span>
                </div>
              </div>
              <div className="pt-1.5 border-t border-sentinel-borderSubtle flex items-center justify-between text-[11px]">
                <span className="font-mono text-sentinel-textSecondary">
                  Inv: {analytics?.investigation_breakdown.total ?? 0} cases
                </span>
                <Link to="/customers" className="font-semibold text-sentinel-primary hover:underline">
                  Directory →
                </Link>
              </div>
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-risk-clear" />
            </div>
          </div>
        ) : null}
      </section>

      {/* ── Stitch 7/5 Analytics & Distribution Grid ─────────────────── */}
      {metrics && (
        <section aria-label="Analytics charts" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left 7 Cols: Monthly Volume & Fraud Trend */}
          <div className="lg:col-span-7 bg-white border border-sentinel-borderDefault rounded-xl p-5 shadow-sm flex flex-col justify-between">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-sentinel-borderSubtle gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-semibold text-sentinel-textPrimary">
                    Transaction Volume &amp; Fraud Trend
                  </h3>
                  <span className="px-2 py-0.5 rounded bg-sentinel-well border border-sentinel-borderDefault text-sentinel-textSecondary font-mono text-[10px] font-semibold uppercase">
                    Monthly MySQL
                  </span>
                </div>
                <p className="text-xs text-sentinel-textSecondary">
                  Chronological transaction counts across P2P_UPI and CNP_ECOM rails
                </p>
              </div>
              <span className="font-mono text-[11px] text-risk-clear font-medium">
                Source: GET /api/v1/overview/analytics
              </span>
            </div>

            <div className="h-[240px] w-full mt-4">
              {analytics && analytics.transaction_trends.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analytics.transaction_trends} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="sentinelVolGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#1769AA" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#1769AA" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#486581' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#486581' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#102A43',
                        border: '1px solid #1B3A57',
                        borderRadius: '8px',
                        color: '#FFFFFF',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="total_count"
                      name="Total Transactions"
                      stroke="#1769AA"
                      strokeWidth={2}
                      fill="url(#sentinelVolGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="fraudulent_count"
                      name="ML Fraudulent"
                      stroke="#D32F2F"
                      strokeWidth={2}
                      fill="#FEECEB"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-sentinel-textSecondary">
                  Loading monthly telemetry…
                </div>
              )}
            </div>

            <div className="mt-3 pt-2.5 border-t border-sentinel-borderSubtle flex flex-wrap items-center justify-between text-xs text-sentinel-textSecondary gap-2">
              <span>
                Coverage: <strong className="font-mono text-sentinel-textPrimary">{scoredTotal.toLocaleString('en-IN')}</strong> scored ·{' '}
                <strong className="font-mono text-sentinel-textPrimary">{unscoredTotal.toLocaleString('en-IN')}</strong> unscored
              </span>
              <Link to="/network" className="text-sentinel-primary font-medium hover:underline">
                Explore Transaction Network →
              </Link>
            </div>
          </div>

          {/* Right 5 Cols: 2 Stacked Distribution Cards */}
          <div className="lg:col-span-5 flex flex-col gap-4 justify-between">
            {/* Card 1: Channel / Payment Rail Breakdown */}
            <div className="bg-white border border-sentinel-borderDefault rounded-xl p-4 shadow-sm">
              <div className="flex items-center justify-between mb-2.5">
                <div>
                  <h3 className="text-sm font-semibold text-sentinel-textPrimary">
                    Transactions by Payment Rail
                  </h3>
                  <p className="text-xs text-sentinel-textSecondary">
                    Real MySQL channel distribution ({metrics.total_transactions.toLocaleString('en-IN')} total)
                  </p>
                </div>
              </div>

              {analytics && analytics.channel_breakdown.length > 0 ? (
                <div className="space-y-3">
                  <div className="h-2.5 w-full rounded-full bg-sentinel-borderDefault overflow-hidden flex">
                    {analytics.channel_breakdown.map((ch, idx) => {
                      const pct = channelTotalCount > 0 ? (ch.total_count / channelTotalCount) * 100 : 0
                      return (
                        <div
                          key={ch.transaction_type}
                          className={idx === 0 ? 'bg-sentinel-primary h-full' : 'bg-risk-warning h-full'}
                          style={{ width: `${pct}%` }}
                          title={`${ch.transaction_type}: ${pct.toFixed(1)}%`}
                        />
                      )
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    {analytics.channel_breakdown.map((ch, idx) => {
                      const pct = channelTotalCount > 0 ? (ch.total_count / channelTotalCount) * 100 : 0
                      return (
                        <div key={ch.transaction_type} className="p-2.5 rounded-lg bg-sentinel-well border border-sentinel-borderDefault">
                          <div className="flex items-center gap-1.5">
                            <span className={`w-2.5 h-2.5 rounded-full ${idx === 0 ? 'bg-sentinel-primary' : 'bg-risk-warning'}`} />
                            <span className="font-semibold text-sentinel-textPrimary">{ch.transaction_type}</span>
                          </div>
                          <div className="flex items-baseline justify-between mt-1">
                            <span className="font-mono font-bold text-sentinel-textPrimary">{pct.toFixed(1)}%</span>
                            <span className="font-mono text-[11px] text-sentinel-textSecondary">
                              {ch.total_count.toLocaleString('en-IN')} txns
                            </span>
                          </div>
                          <p className="font-mono text-[10px] text-risk-critical mt-0.5">
                            {ch.fraudulent_count} ML flagged
                          </p>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-sentinel-textSecondary py-4">Loading channel breakdown…</p>
              )}
            </div>

            {/* Card 2: Risk Tier Distribution & Fraud Rate Gauge */}
            <div className="bg-white border border-sentinel-borderDefault rounded-xl p-4 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h3 className="text-sm font-semibold text-sentinel-textPrimary">
                    Risk Tier &amp; Fraud Rate
                  </h3>
                  <p className="text-xs text-sentinel-textSecondary">
                    Scored transaction risk distribution
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-sentinel-textPrimary">
                  {metrics.fraud_rate.toFixed(2)}% fraud rate
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                <div className="sm:col-span-7 space-y-2 text-xs">
                  {([
                    { label: 'HIGH', count: analytics?.risk_distribution.HIGH ?? metrics.high_risk_transactions, bar: 'bg-risk-critical', txt: 'text-risk-critical' },
                    { label: 'MEDIUM', count: analytics?.risk_distribution.MEDIUM ?? 0, bar: 'bg-risk-warning', txt: 'text-risk-warning' },
                    { label: 'LOW', count: analytics?.risk_distribution.LOW ?? 0, bar: 'bg-risk-clear', txt: 'text-risk-clear' },
                    { label: 'UNSCORED', count: analytics?.risk_distribution.NOT_SCORED ?? unscoredTotal, bar: 'bg-slate-400', txt: 'text-sentinel-textSecondary' },
                  ]).map(item => {
                    const pct = metrics.total_transactions > 0 ? (item.count / metrics.total_transactions) * 100 : 0
                    return (
                      <div key={item.label} className="flex items-center gap-2">
                        <span className={`w-16 text-[10px] font-bold uppercase ${item.txt}`}>{item.label}</span>
                        <div className="flex-1 h-2 rounded-full bg-sentinel-well overflow-hidden border border-sentinel-borderSubtle">
                          <div className={`${item.bar} h-full rounded-full`} style={{ width: `${Math.max(pct, item.count > 0 ? 3 : 0)}%` }} />
                        </div>
                        <span className="w-16 text-right font-mono text-[11px] text-sentinel-textPrimary">
                          {item.count.toLocaleString('en-IN')}
                        </span>
                      </div>
                    )
                  })}
                </div>
                <div className="sm:col-span-5 flex justify-center">
                  <FraudRateGauge rate={metrics.fraud_rate} />
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {metricsLoading && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card><CardBody><SkeletonGauge /></CardBody></Card>
          <Card><CardBody><SkeletonGauge /></CardBody></Card>
          <Card><CardBody><SkeletonBar /></CardBody></Card>
        </div>
      )}

      {/* ── Controlled Batch Scoring Panel ───────────────────────────── */}
      {metrics && (
        <div ref={batchSectionRef}>
          <Card>
            <CardHeader
              title="Controlled ML Batch Scoring"
              subtitle={`Coverage: ${scoredTotal.toLocaleString('en-IN')} / ${metrics.total_transactions.toLocaleString('en-IN')} scored (${coveragePct.toFixed(2)}%) · ${unscoredTotal.toLocaleString('en-IN')} unscored remaining`}
              action={
                <span className="inline-flex items-center gap-1.5 text-xs text-sentinel-textSecondary">
                  <Cpu className="w-3.5 h-3.5 text-sentinel-primary" />
                  POST /api/v1/scoring/run
                </span>
              }
            />
            <CardBody className="space-y-4">
              <p className="text-xs text-sentinel-textSecondary">
                Historical seeded transactions remain unscored until explicitly evaluated by an analyst.
                Run controlled batches below using strictly prior sender history and the saved decision threshold.
              </p>

              <form onSubmit={handleRunControlledScoring} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div>
                  <label htmlFor="dash_model" className="block text-xs font-semibold text-sentinel-textPrimary mb-1">
                    ML Model
                  </label>
                  <select
                    id="dash_model"
                    value={selectedModel}
                    onChange={e => setSelectedModel(e.target.value)}
                    disabled={scoringRunning}
                    className="select h-9 text-xs w-full"
                  >
                    {models.length === 0 ? (
                      <option value="">Default Saved Model</option>
                    ) : (
                      models.map(m => (
                        <option key={m.model_key} value={m.model_key}>
                          {m.display_name} (thr {m.threshold.toFixed(2)})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label htmlFor="dash_batch_size" className="block text-xs font-semibold text-sentinel-textPrimary mb-1">
                    Batch Size
                  </label>
                  <select
                    id="dash_batch_size"
                    value={batchSize}
                    onChange={e => setBatchSize(Number(e.target.value))}
                    disabled={scoringRunning}
                    className="select h-9 text-xs w-full"
                  >
                    <option value={50}>50 transactions</option>
                    <option value={100}>100 transactions</option>
                    <option value={250}>250 transactions</option>
                    <option value={500}>500 transactions</option>
                    <option value={1000}>1,000 transactions</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="dash_batch_count" className="block text-xs font-semibold text-sentinel-textPrimary mb-1">
                    Batches
                  </label>
                  <select
                    id="dash_batch_count"
                    value={batchCount}
                    onChange={e => setBatchCount(Number(e.target.value))}
                    disabled={scoringRunning}
                    className="select h-9 text-xs w-full"
                  >
                    <option value={1}>1 batch ({batchSize.toLocaleString('en-IN')} max)</option>
                    <option value={2}>2 batches ({(batchSize * 2).toLocaleString('en-IN')} max)</option>
                    <option value={5}>5 batches ({(batchSize * 5).toLocaleString('en-IN')} max)</option>
                    <option value={10}>10 batches ({(batchSize * 10).toLocaleString('en-IN')} max)</option>
                  </select>
                </div>

                <label className="inline-flex items-center gap-2 h-9 px-3 rounded border border-sentinel-borderDefault bg-sentinel-well text-xs text-sentinel-textPrimary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoCreateAlerts}
                    onChange={e => setAutoCreateAlerts(e.target.checked)}
                    disabled={scoringRunning}
                    className="rounded border-sentinel-borderStrong"
                  />
                  Auto-create Alerts
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={scoringRunning || unscoredTotal === 0}
                    className="btn-primary h-9 flex-1 justify-center"
                  >
                    {scoringRunning ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Scoring…
                      </>
                    ) : (
                      <>
                        <Cpu className="w-3.5 h-3.5" />
                        Run Batch Scoring
                      </>
                    )}
                  </button>
                  {scoringRunning && (
                    <button
                      type="button"
                      onClick={() => { stopRequestedRef.current = true }}
                      className="btn-secondary h-9 px-2.5 text-xs"
                      title="Stop after current batch"
                    >
                      <Square className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </form>

              {scoringError && <ApiError type="error" message={scoringError} />}

              {batchProgress && (
                <div className="p-3 rounded-lg bg-sentinel-well border border-sentinel-borderDefault space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold text-sentinel-textPrimary">
                      {scoringRunning ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-sentinel-primary" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-risk-clear" />
                      )}
                      {scoringRunning
                        ? `Running batch ${Math.min(batchProgress.completedBatches + 1, batchProgress.totalBatches)} of ${batchProgress.totalBatches}…`
                        : batchProgress.stoppedEarly
                          ? 'Batch scoring stopped by analyst'
                          : 'Batch scoring complete'}
                    </span>
                    <span className="font-mono text-sentinel-textSecondary">
                      Model: {batchProgress.modelVersion}
                    </span>
                  </div>

                  <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-sentinel-primary transition-all duration-300"
                      style={{
                        width: `${Math.round((batchProgress.completedBatches / Math.max(1, batchProgress.totalBatches)) * 100)}%`,
                      }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-sentinel-textSecondary">
                    <span>Scored: <strong className="font-mono text-sentinel-textPrimary">{batchProgress.scoredCount}</strong></span>
                    <span>Fraudulent: <strong className="font-mono text-risk-critical">{batchProgress.fraudulentCount}</strong></span>
                    <span>Legitimate: <strong className="font-mono text-risk-clear">{batchProgress.legitimateCount}</strong></span>
                    <span>Alerts Created: <strong className="font-mono text-sentinel-textPrimary">{batchProgress.alertsCreated}</strong></span>
                    {batchProgress.skippedCount > 0 && (
                      <span>Skipped: <strong className="font-mono">{batchProgress.skippedCount}</strong></span>
                    )}
                  </div>
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {/* ── Live Recent Transactions & Open Fraud Alerts ─────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader
            title="Recent Transactions"
            subtitle="Live feed · GET /api/v1/transactions"
            action={
              <Link to="/transactions" className="text-xs text-sentinel-primary hover:underline font-medium">
                View all →
              </Link>
            }
          />
          <CardBody className="p-0">
            {txnsLoading ? (
              <div className="flex items-center justify-center py-10">
                <Spinner />
              </div>
            ) : txnsError ? (
              <div className="p-4 space-y-2">
                <ApiError type="error" message={txnsError} />
                <button type="button" onClick={() => void loadRecentTransactions()} className="btn-secondary text-xs">
                  <RefreshCw className="w-3.5 h-3.5" /> Retry
                </button>
              </div>
            ) : recentTxns.length === 0 ? (
              <EmptyState
                icon={<ArrowLeftRight className="w-7 h-7" />}
                title="No transactions found"
                message="No transaction records were returned by the database."
              />
            ) : (
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Channel</th>
                      <th>Counterparty</th>
                      <th className="text-right">Amount</th>
                      <th>Risk</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentTxns.map(txn => {
                      const counterparty =
                        txn.MerchantName ??
                        txn.ReceiverUPIID ??
                        (txn.ReceiverAccountNumber ? String(txn.ReceiverAccountNumber) : '—')
                      return (
                        <tr key={txn.TransactionID}>
                          <td className="font-mono text-xs font-medium">
                            <Link to={`/transactions/${txn.TransactionID}`} className="text-sentinel-primary hover:underline">
                              #{txn.TransactionID}
                            </Link>
                          </td>
                          <td className="text-xs text-sentinel-textSecondary">
                            {txn.TransactionTypeName ?? `Type ${txn.TransactionTypeID}`}
                          </td>
                          <td className="text-xs text-sentinel-textPrimary truncate max-w-[140px]" title={counterparty}>
                            {counterparty}
                          </td>
                          <td className="text-right font-mono text-xs font-medium">
                            ₹{Number(txn.Amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td>
                            <Badge value={txn.RiskStatus ?? 'NOT_SCORED'} />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Open Fraud Alerts"
            subtitle="Alert queue · GET /api/v1/alerts"
            action={
              <Link to="/alerts" className="text-xs text-sentinel-primary hover:underline font-medium">
                View all →
              </Link>
            }
          />
          <CardBody className="p-0">
            {alertsLoading ? (
              <div className="flex items-center justify-center py-10">
                <Spinner />
              </div>
            ) : alertsError ? (
              <div className="p-4 space-y-2">
                <ApiError type="error" message={alertsError} />
                <button type="button" onClick={() => void loadOpenAlerts()} className="btn-secondary text-xs">
                  <RefreshCw className="w-3.5 h-3.5" /> Retry
                </button>
              </div>
            ) : openAlerts.length === 0 ? (
              <EmptyState
                icon={<ShieldAlert className="w-7 h-7" />}
                title="No open fraud alerts"
                message="All raised fraud alerts have been triaged or closed."
              />
            ) : (
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Alert</th>
                      <th>Txn</th>
                      <th className="text-right">Score</th>
                      <th className="text-right">Amount</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {openAlerts.map(alert => (
                      <tr key={alert.AlertID}>
                        <td className="font-mono text-xs font-medium">
                          <Link to={`/alerts/${alert.AlertID}`} className="text-sentinel-primary hover:underline">
                            #{alert.AlertID}
                          </Link>
                        </td>
                        <td className="font-mono text-xs">
                          <Link to={`/transactions/${alert.TransactionID}`} className="text-sentinel-textPrimary hover:underline">
                            #{alert.TransactionID}
                          </Link>
                        </td>
                        <td className="text-right font-mono text-xs font-semibold text-risk-critical">
                          {Number(alert.RiskScoreAtAlert).toFixed(4)}
                        </td>
                        <td className="text-right font-mono text-xs">
                          ₹{Number(alert.Amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td>
                          <Badge value={alert.ReviewStatus} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
