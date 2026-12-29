import { useAuth } from '../context/AuthContext'
import { responseVisible } from '../response/access'
import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, ShieldAlert, Search } from 'lucide-react'
import { Card, CardHeader, CardBody } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import EmptyState from '../components/ui/EmptyState'
import ApiError from '../components/ui/ApiError'
import { Spinner } from '../components/ui/Spinner'
import { fetchAlertDetail, updateAlertStatus } from '../api/alerts'
import type { AlertReviewStatus, FraudAlert } from '../types/api'

const ALERT_STATUSES: AlertReviewStatus[] = [
  'OPEN',
  'UNDER_REVIEW',
  'FALSE_POSITIVE',
  'CONFIRMED_FRAUD',
  'CLOSED',
]

export default function AlertDetail() {
  const { user } = useAuth()
  const { id } = useParams<{ id: string }>()
  const [alert, setAlert] = useState<FraudAlert | null>(null)
  const [selectedStatus, setSelectedStatus] = useState<AlertReviewStatus>('OPEN')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    let active = true
    setLoading(true)
    setError(null)
    fetchAlertDetail(id)
      .then(data => {
        if (!active) return
        setAlert(data.alert)
        setSelectedStatus(data.alert.ReviewStatus)
      })
      .catch(err => {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Failed to load alert details.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id])

  async function handleStatusSave(e: React.FormEvent) {
    e.preventDefault()
    if (!id) return
    setSaving(true)
    setError(null)
    setSaveMessage(null)
    try {
      const res = await updateAlertStatus(id, selectedStatus)
      setAlert(prev => (prev ? { ...prev, ReviewStatus: res.new_status } : prev))
      setSaveMessage(`Status updated from ${res.previous_status} to ${res.new_status}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update alert status.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5 animate-fade-in max-w-4xl">
      <div className="flex items-center gap-3">
        <Link to="/alerts" className="btn-secondary text-xs">
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </Link>
        <div>
          <h2 className="text-sm font-semibold text-sentinel-textPrimary">Alert #{id}</h2>
          <p className="text-xs text-sentinel-textSecondary">
            Alert details, associated transaction, and review triage
          </p>
          {responseVisible(import.meta.env.VITE_SENTINEL_RESPONSE, user?.role) && alert?.InvestigationID &&
            <Link className="text-sky-700 underline" to={`/response?case=${alert.InvestigationID}&account=${alert.SenderAccountNumber}`}>Fraud response</Link>}
        </div>
      </div>

      {error && <ApiError type="error" message={error} />}

      {loading ? (
        <Card>
          <CardBody className="flex items-center justify-center py-12">
            <Spinner />
          </CardBody>
        </Card>
      ) : !alert ? (
        <Card>
          <CardBody>
            <EmptyState
              icon={<ShieldAlert className="w-8 h-8" />}
              title="Alert not found"
              message={`No fraud alert found for ID #${id}.`}
            />
          </CardBody>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader
              title="Alert Details"
              subtitle={`Raised ${new Date(alert.AlertDate).toLocaleString()}`}
              action={
                alert.InvestigationID ? (
                  <Link
                    to={`/investigations/${alert.InvestigationID}`}
                    className="btn-secondary text-xs"
                  >
                    <Search className="w-3.5 h-3.5" />
                    View Investigation #{alert.InvestigationID}
                  </Link>
                ) : (
                  <Link
                    to={`/investigations?alertId=${alert.AlertID}`}
                    className="btn-primary text-xs"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Start Investigation
                  </Link>
                )
              }
            />
            <CardBody>
              <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Alert ID</dt>
                  <dd className="font-mono text-sentinel-textPrimary font-semibold">#{alert.AlertID}</dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Linked Transaction</dt>
                  <dd className="font-mono">
                    <Link
                      to={`/transactions/${alert.TransactionID}`}
                      className="text-sentinel-primary hover:text-sentinel-primaryHover font-medium underline-offset-2 hover:underline"
                    >
                      #{alert.TransactionID}
                    </Link>
                  </dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Review Status</dt>
                  <dd><Badge value={alert.ReviewStatus} /></dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Risk Score at Alert</dt>
                  <dd className="font-mono text-sentinel-textPrimary font-semibold">
                    {alert.RiskScoreAtAlert !== null ? Number(alert.RiskScoreAtAlert).toFixed(4) : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Transaction Amount</dt>
                  <dd className="font-mono text-sentinel-textPrimary font-semibold">
                    ₹{Number(alert.Amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Sender Account</dt>
                  <dd className="font-mono text-sentinel-textPrimary">{alert.SenderAccountNumber}</dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Channel / Merchant</dt>
                  <dd className="text-sentinel-textPrimary">
                    {alert.TransactionTypeName ?? '—'}
                    {alert.MerchantName ? ` · ${alert.MerchantName}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Current Risk Status</dt>
                  <dd>
                    {alert.RiskStatus ? <Badge value={alert.RiskStatus} /> : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Model Version</dt>
                  <dd className="font-mono text-sentinel-textPrimary">{alert.ModelVersion ?? '—'}</dd>
                </div>
                <div className="sm:col-span-2 md:col-span-3">
                  <dt className="text-sentinel-textSecondary mb-1">Alert Reason</dt>
                  <dd className="text-sentinel-textPrimary">{alert.AlertReason}</dd>
                </div>
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Update Review Status"
              subtitle="Transition this alert through the triage workflow"
            />
            <CardBody>
              <form onSubmit={handleStatusSave} className="flex flex-wrap items-end gap-3">
                <div className="min-w-56">
                  <label htmlFor="detail_status" className="block text-xs font-semibold text-sentinel-textPrimary mb-1.5">
                    Review Status
                  </label>
                  <select
                    id="detail_status"
                    value={selectedStatus}
                    onChange={e => setSelectedStatus(e.target.value as AlertReviewStatus)}
                    className="select"
                  >
                    {ALERT_STATUSES.map(status => (
                      <option key={status} value={status}>
                        {status.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </div>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? 'Saving…' : 'Save Status'}
                </button>
              </form>

              {saveMessage && (
                <div
                  role="status"
                  className="mt-4 flex items-center gap-2 p-3 rounded-lg bg-risk-clearBg border border-risk-clearBorder text-xs text-risk-clear"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{saveMessage}</span>
                </div>
              )}
            </CardBody>
          </Card>
        </>
      )}
    </div>
  )
}
