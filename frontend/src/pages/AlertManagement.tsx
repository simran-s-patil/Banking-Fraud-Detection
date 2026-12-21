/**
 * Fraud Alert Centre & Forensic Triage
 * Connected to GET /api/v1/alerts, POST /api/v1/alerts/generate, and PATCH /api/v1/alerts/:id/status.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Search,
  RotateCcw,
  ShieldAlert,
  Edit3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Zap,
} from 'lucide-react'
import { useFormValidation } from '../hooks/useFormValidation'
import {
  requiredPositiveInteger,
  requiredSelect,
  requiredIntegerInRange,
} from '../lib/validators'
import { FormField, FormSection } from '../components/forms/FormField'
import { Card, CardHeader, CardBody } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import ApiError from '../components/ui/ApiError'
import EmptyState from '../components/ui/EmptyState'
import { Spinner } from '../components/ui/Spinner'
import { fetchAlerts, generateAlerts, updateAlertStatus, type AlertSearchParams } from '../api/alerts'
import { fetchOverviewAnalytics, type OverviewAnalytics } from '../api/metrics'
import type { AlertReviewStatus, FraudAlert } from '../types/api'

const ALERT_STATUSES = [
  { value: 'OPEN',             label: 'Open' },
  { value: 'UNDER_REVIEW',     label: 'Under Review' },
  { value: 'FALSE_POSITIVE',   label: 'False Positive' },
  { value: 'CONFIRMED_FRAUD',  label: 'Confirmed Fraud' },
  { value: 'CLOSED',           label: 'Closed' },
]

const RISK_LEVELS = [
  { value: 'HIGH',   label: 'High Risk' },
  { value: 'MEDIUM', label: 'Medium Risk' },
  { value: 'LOW',    label: 'Low Risk' },
]

type AlertSearchForm = {
  reviewStatus: string
  riskStatus:   string
  limit:        string
}

const SEARCH_INITIAL: AlertSearchForm = { reviewStatus: '', riskStatus: '', limit: '25' }

type AlertUpdateForm = {
  alertId:   string
  newStatus: string
}

const UPDATE_INITIAL: AlertUpdateForm = { alertId: '', newStatus: '' }

export default function AlertManagement() {
  const search = useFormValidation<AlertSearchForm>(SEARCH_INITIAL, {
    limit: requiredIntegerInRange('Rows Per Page', 1, 200),
  })

  const update = useFormValidation<AlertUpdateForm>(UPDATE_INITIAL, {
    alertId:   requiredPositiveInteger('Alert ID'),
    newStatus: requiredSelect('new status'),
  })

  const [alerts, setAlerts] = useState<FraudAlert[]>([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [pageSize, setPageSize] = useState(25)
  const [activeParams, setActiveParams] = useState<AlertSearchParams>({ limit: 25, offset: 0 })
  const [loading, setLoading] = useState(true)
  const [searchError, setSearchError] = useState<string | null>(null)

  const [generating, setGenerating] = useState(false)
  const [generateNotice, setGenerateNotice] = useState<string | null>(null)

  const [updating, setUpdating] = useState(false)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [updateSuccess, setUpdateSuccess] = useState<{
    alert_id: number
    previous_status: string
    new_status: string
  } | null>(null)

  async function loadAlerts(params: AlertSearchParams) {
    setLoading(true)
    setSearchError(null)
    try {
      const data = await fetchAlerts(params)
      setAlerts(data.alerts)
      setTotal(data.total ?? data.alerts.length)
      setOffset(data.offset ?? params.offset ?? 0)
      setPageSize(data.limit ?? params.limit ?? 25)
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Failed to load alerts.')
      setAlerts([])
      setTotal(0)
    } finally {
      setLoading(false)
    }
  }

  const [alertBreakdown, setAlertBreakdown] = useState<OverviewAnalytics['alert_breakdown'] | null>(null)

  useEffect(() => {
    void loadAlerts({ limit: 25, offset: 0 })
    fetchOverviewAnalytics()
      .then(res => setAlertBreakdown(res.alert_breakdown))
      .catch(() => {})
  }, [])

  function handleQuickStatusFilter(statusValue: string) {
    search.handleChange('reviewStatus', statusValue)
    const params: AlertSearchParams = {
      review_status: statusValue || undefined,
      risk_status:   search.values.riskStatus || undefined,
      limit:         Number(search.values.limit) || 25,
      offset:        0,
    }
    setActiveParams(params)
    void loadAlerts(params)
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    if (!search.validate()) return
    const params: AlertSearchParams = {
      review_status: search.values.reviewStatus || undefined,
      risk_status:   search.values.riskStatus || undefined,
      limit:         Number(search.values.limit),
      offset:        0,
    }
    setActiveParams(params)
    void loadAlerts(params)
  }

  function handleReset() {
    search.handleReset()
    const params = { limit: 25, offset: 0 }
    setActiveParams(params)
    void loadAlerts(params)
  }

  async function handleGenerateAlerts() {
    setGenerating(true)
    setSearchError(null)
    setGenerateNotice(null)
    try {
      const res = await generateAlerts(200)
      setGenerateNotice(
        `Scanned ${res.candidate_count} flagged transaction${res.candidate_count === 1 ? '' : 's'} without alerts; created ${res.alerts_created} new alert${res.alerts_created === 1 ? '' : 's'}.`,
      )
      await loadAlerts(activeParams)
      fetchOverviewAnalytics().then(res => setAlertBreakdown(res.alert_breakdown)).catch(() => {})
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Failed to generate alerts.')
    } finally {
      setGenerating(false)
    }
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault()
    if (!update.validate()) return
    setUpdating(true)
    setUpdateError(null)
    setUpdateSuccess(null)
    try {
      const result = await updateAlertStatus(
        Number(update.values.alertId),
        update.values.newStatus as AlertReviewStatus,
      )
      setUpdateSuccess(result)
      await loadAlerts(activeParams)
      fetchOverviewAnalytics().then(res => setAlertBreakdown(res.alert_breakdown)).catch(() => {})
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Failed to update alert status.')
    } finally {
      setUpdating(false)
    }
  }

  const currentPage = Math.floor(offset / Math.max(1, pageSize)) + 1
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)))

  return (
    <div className="space-y-4 animate-fade-in max-w-7xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-risk-criticalBg border border-risk-criticalBorder">
            <ShieldAlert className="w-4 h-4 text-risk-critical" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-sentinel-textPrimary">Fraud Alert Centre &amp; Forensic Triage</h2>
            <p className="text-xs text-sentinel-textSecondary">
              Review ML-flagged fraud alerts, filter by status or risk tier, and launch investigations
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleGenerateAlerts}
          disabled={generating}
          className="btn-secondary text-xs"
        >
          <Zap className="w-3.5 h-3.5 text-sentinel-primary" />
          {generating ? 'Syncing Alerts…' : 'Sync Alerts for Flagged Txns'}
        </button>
      </div>

      {/* Compact KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-sentinel-borderDefault rounded-xl p-3.5 shadow-sm relative overflow-hidden">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-sentinel-textSecondary">Total Alerts</p>
          <p className="mono-kpi mt-1">{(alertBreakdown?.total ?? total).toLocaleString('en-IN')}</p>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-sentinel-primary" />
        </div>
        <div className="bg-white border border-sentinel-borderDefault rounded-xl p-3.5 shadow-sm relative overflow-hidden">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-sentinel-textSecondary">Open Queue</p>
          <p className="mono-kpi mt-1 text-risk-critical">{(alertBreakdown?.OPEN ?? 0).toLocaleString('en-IN')}</p>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-risk-critical" />
        </div>
        <div className="bg-white border border-sentinel-borderDefault rounded-xl p-3.5 shadow-sm relative overflow-hidden">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-sentinel-textSecondary">Under Review</p>
          <p className="mono-kpi mt-1 text-risk-warning">{(alertBreakdown?.UNDER_REVIEW ?? 0).toLocaleString('en-IN')}</p>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-risk-warning" />
        </div>
        <div className="bg-white border border-sentinel-borderDefault rounded-xl p-3.5 shadow-sm relative overflow-hidden">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-sentinel-textSecondary">Confirmed Fraud</p>
          <p className="mono-kpi mt-1 text-risk-clear">{(alertBreakdown?.CONFIRMED_FRAUD ?? 0).toLocaleString('en-IN')}</p>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-risk-clear" />
        </div>
      </div>

      {/* Quick Filter Chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => handleQuickStatusFilter('')}
          className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
            !activeParams.review_status
              ? 'bg-sentinel-primary text-white border-sentinel-primary'
              : 'bg-white text-sentinel-textSecondary border-sentinel-borderStrong hover:bg-sentinel-well'
          }`}
        >
          All ({alertBreakdown?.total ?? total})
        </button>
        {ALERT_STATUSES.map(s => {
          const isSelected = activeParams.review_status === s.value
          const cnt = alertBreakdown ? alertBreakdown[s.value as keyof typeof alertBreakdown] : undefined
          return (
            <button
              key={s.value}
              type="button"
              onClick={() => handleQuickStatusFilter(s.value)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                isSelected
                  ? 'bg-sentinel-primary text-white border-sentinel-primary'
                  : 'bg-white text-sentinel-textSecondary border-sentinel-borderStrong hover:bg-sentinel-well'
              }`}
            >
              {s.label}{typeof cnt === 'number' ? ` (${cnt})` : ''}
            </button>
          )
        })}
      </div>

      {generateNotice && (
        <div
          role="status"
          className="flex items-center gap-2.5 p-3 rounded-lg bg-risk-clearBg border border-risk-clearBorder text-xs text-risk-clear"
        >
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{generateNotice}</span>
        </div>
      )}

      {/* Master-Detail Triage Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      <div className="xl:col-span-8">
      {/* Alert Search & Queue */}
      <Card>
        <CardHeader
          title="Alert Queue"
          subtitle={
            loading
              ? 'Loading alerts…'
              : `Showing ${total === 0 ? 0 : offset + 1}–${offset + alerts.length} of ${total.toLocaleString('en-IN')} alert${total === 1 ? '' : 's'}`
          }
          action={
            total > pageSize ? (
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  disabled={loading || offset === 0}
                  onClick={() => {
                    const p = { ...activeParams, offset: Math.max(0, offset - pageSize) }
                    setActiveParams(p)
                    void loadAlerts(p)
                  }}
                  className="btn-secondary h-7 px-2.5 text-xs"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <span className="font-mono text-sentinel-textSecondary">
                  Page {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={loading || offset + alerts.length >= total}
                  onClick={() => {
                    const p = { ...activeParams, offset: offset + pageSize }
                    setActiveParams(p)
                    void loadAlerts(p)
                  }}
                  className="btn-secondary h-7 px-2.5 text-xs"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : null
          }
        />
        <CardBody className="space-y-5">
          <form
            onSubmit={handleSearch}
            noValidate
            aria-label="Alert Search Form"
            className="space-y-4"
          >
            <FormSection title="Filter Criteria" subtitle="Filter by review workflow state or transaction risk tier">
              <FormField id="search_reviewStatus" label="Review Status">
                <select
                  id="search_reviewStatus"
                  value={search.values.reviewStatus}
                  onChange={e => search.handleChange('reviewStatus', e.target.value)}
                  className="select"
                >
                  <option value="">All Statuses</option>
                  {ALERT_STATUSES.map(s => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </FormField>

              <FormField id="search_riskStatus" label="Risk Level">
                <select
                  id="search_riskStatus"
                  value={search.values.riskStatus}
                  onChange={e => search.handleChange('riskStatus', e.target.value)}
                  className="select"
                >
                  <option value="">All Risk Levels</option>
                  {RISK_LEVELS.map(r => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </FormField>

              <FormField
                id="search_limit"
                label="Rows Per Page"
                required
                error={search.touched.limit ? search.errors.limit : undefined}
                hint="1 – 200 alerts"
              >
                <input
                  type="number"
                  min="1"
                  max="200"
                  step="1"
                  value={search.values.limit}
                  onChange={e => search.handleChange('limit', e.target.value)}
                  onBlur={() => search.handleBlur('limit')}
                  id="search_limit"
                  className={`input ${search.errors.limit && search.touched.limit ? 'border-risk-critical' : ''}`}
                />
              </FormField>
            </FormSection>

            <div className="flex items-center gap-3 pt-2 border-t border-sentinel-borderDefault">
              <button type="submit" className="btn-primary">
                <Search className="w-3.5 h-3.5" />
                Filter Alerts
              </button>
              <button type="button" onClick={handleReset} className="btn-secondary">
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </form>

          {searchError && <ApiError type="error" message={searchError} />}

          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Spinner />
            </div>
          ) : alerts.length === 0 ? (
            <EmptyState
              icon={<ShieldAlert className="w-7 h-7" />}
              title="No matching alerts"
              message="Score transactions via Transaction Monitoring or adjust your alert filters."
            />
          ) : (
            <div className="table-container overflow-x-auto border border-sentinel-borderDefault rounded-lg">
              <table className="data-table w-full">
                <thead>
                  <tr>
                    <th className="whitespace-nowrap">Alert</th>
                    <th className="whitespace-nowrap">Txn</th>
                    <th className="whitespace-nowrap">Raised</th>
                    <th className="text-right whitespace-nowrap">Score</th>
                    <th className="text-right whitespace-nowrap">Amount</th>
                    <th>Reason</th>
                    <th className="whitespace-nowrap">Status</th>
                    <th className="whitespace-nowrap">Investigation</th>
                    <th className="text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {alerts.map(a => (
                    <tr key={a.AlertID}>
                      <td className="font-mono whitespace-nowrap">
                        <Link
                          to={`/alerts/${a.AlertID}`}
                          className="text-sentinel-primary hover:text-sentinel-primaryHover font-medium underline-offset-2 hover:underline"
                        >
                          #{a.AlertID}
                        </Link>
                      </td>
                      <td className="font-mono whitespace-nowrap">
                        <Link
                          to={`/transactions/${a.TransactionID}`}
                          className="text-sentinel-textPrimary hover:text-sentinel-primary underline-offset-2 hover:underline"
                        >
                          #{a.TransactionID}
                        </Link>
                      </td>
                      <td className="font-mono text-xs text-sentinel-textSecondary whitespace-nowrap">
                        {new Date(a.AlertDate).toLocaleDateString()}
                      </td>
                      <td className="text-right font-mono text-sentinel-textPrimary font-medium tabular-nums whitespace-nowrap">
                        {a.RiskScoreAtAlert !== null ? Number(a.RiskScoreAtAlert).toFixed(4) : '—'}
                      </td>
                      <td className="text-right font-mono text-sentinel-textPrimary font-medium tabular-nums whitespace-nowrap">
                        ₹{Number(a.Amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="text-xs text-sentinel-textSecondary max-w-[150px] xl:max-w-[190px] truncate" title={a.AlertReason}>
                        {a.AlertReason}
                      </td>
                      <td className="whitespace-nowrap">
                        <Badge value={a.ReviewStatus} />
                      </td>
                      <td className="text-xs whitespace-nowrap">
                        {a.InvestigationID ? (
                          <Link
                            to={`/investigations/${a.InvestigationID}`}
                            className="font-mono text-sentinel-primary hover:underline"
                          >
                            Inv #{a.InvestigationID}
                          </Link>
                        ) : (
                          <Link
                            to={`/investigations?alertId=${a.AlertID}`}
                            className="text-sentinel-primary hover:underline font-medium"
                          >
                            + Investigate
                          </Link>
                        )}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            update.handleChange('alertId', String(a.AlertID))
                            update.handleChange('newStatus', a.ReviewStatus)
                          }}
                          className="text-xs text-sentinel-primary hover:text-sentinel-primaryHover font-medium"
                        >
                          Select
                        </button>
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

      {/* Right 4 Cols: Master-Detail Triage Panel */}
      <div className="xl:col-span-4">
      {/* Update Status Form */}
      <Card>
        <CardHeader
          title="Update Alert Review Status"
          subtitle="Transition an alert through its triage workflow"
        />
        <CardBody>
          <div className="mb-5 p-3 rounded-lg bg-sentinel-well border border-sentinel-borderDefault">
            <p className="text-xs font-semibold text-sentinel-textSecondary mb-2">
              Alert workflow states (MySQL Fraud_Alert.ReviewStatus):
            </p>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {ALERT_STATUSES.map((s, i) => (
                <span key={s.value} className="flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-full bg-white border border-sentinel-borderStrong text-sentinel-textPrimary font-mono text-[11px]">
                    {s.value}
                  </span>
                  {i < ALERT_STATUSES.length - 1 && (
                    <span className="text-sentinel-textMuted">→</span>
                  )}
                </span>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleUpdate}
            noValidate
            aria-label="Alert Status Update Form"
            className="space-y-5"
          >
            <FormSection title="Target Alert" subtitle="Select a row above or enter an Alert ID">
              <FormField
                id="update_alertId"
                label="Alert ID"
                required
                error={update.touched.alertId ? update.errors.alertId : undefined}
                hint="Positive integer Alert ID"
              >
                <input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="e.g. 1"
                  value={update.values.alertId}
                  onChange={e => update.handleChange('alertId', e.target.value)}
                  onBlur={() => update.handleBlur('alertId')}
                  id="update_alertId"
                  className={`input ${update.errors.alertId && update.touched.alertId ? 'border-risk-critical' : ''}`}
                />
              </FormField>

              <FormField
                id="update_newStatus"
                label="New Review Status"
                required
                error={update.touched.newStatus ? update.errors.newStatus : undefined}
              >
                <select
                  value={update.values.newStatus}
                  onChange={e => update.handleChange('newStatus', e.target.value)}
                  onBlur={() => update.handleBlur('newStatus')}
                  id="update_newStatus"
                  className={`select ${update.errors.newStatus && update.touched.newStatus ? 'border-risk-critical' : ''}`}
                >
                  <option value="">Select new status…</option>
                  {ALERT_STATUSES.map(s => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </FormField>
            </FormSection>

            <div className="flex items-center gap-3 pt-2 border-t border-sentinel-borderDefault">
              <button type="submit" disabled={updating} className="btn-primary">
                <Edit3 className="w-3.5 h-3.5" />
                {updating ? 'Updating…' : 'Update Status'}
              </button>
              <button
                type="button"
                onClick={() => { update.handleReset(); setUpdateError(null); setUpdateSuccess(null) }}
                className="btn-secondary"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </form>

          {updateError && (
            <div className="mt-4">
              <ApiError type="error" message={updateError} />
            </div>
          )}

          {updateSuccess && (
            <div
              role="status"
              className="mt-4 flex items-center gap-2.5 p-3 rounded-lg bg-risk-clearBg border border-risk-clearBorder text-xs text-risk-clear"
            >
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>
                Alert <strong className="font-mono">#{updateSuccess.alert_id}</strong> updated from{' '}
                <strong className="font-mono">{updateSuccess.previous_status}</strong> to{' '}
                <strong className="font-mono">{updateSuccess.new_status}</strong>.
              </span>
            </div>
          )}
        </CardBody>
      </Card>
      </div>
      </div>
    </div>
  )
}
