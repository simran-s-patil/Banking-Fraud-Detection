import { useAuth } from '../context/AuthContext'
import { responseVisible } from '../response/access'
import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Save, Search } from 'lucide-react'
import { Card, CardHeader, CardBody } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import EmptyState from '../components/ui/EmptyState'
import ApiError from '../components/ui/ApiError'
import { Spinner } from '../components/ui/Spinner'
import { fetchInvestigationDetail, updateInvestigation } from '../api/investigations'
import type {
  Investigation,
  InvestigationOutcome,
  ResolutionStatus,
} from '../types/api'

const OUTCOMES: InvestigationOutcome[] = [
  'PENDING',
  'CONFIRMED_FRAUD',
  'FALSE_POSITIVE',
  'INCONCLUSIVE',
]

const RESOLUTION_STATUSES: ResolutionStatus[] = [
  'OPEN',
  'IN_PROGRESS',
  'RESOLVED',
]

export default function InvestigationDetail() {
  const { user } = useAuth()
  const { id } = useParams<{ id: string }>()
  const [inv, setInv] = useState<Investigation | null>(null)
  const [notes, setNotes] = useState('')
  const [outcome, setOutcome] = useState<InvestigationOutcome>('PENDING')
  const [resolutionStatus, setResolutionStatus] = useState<ResolutionStatus>('OPEN')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    let active = true
    setLoading(true)
    setError(null)
    fetchInvestigationDetail(id)
      .then(data => {
        if (!active) return
        setInv(data.investigation)
        setNotes(data.investigation.Notes ?? '')
        setOutcome(data.investigation.Outcome)
        setResolutionStatus(data.investigation.ResolutionStatus)
      })
      .catch(err => {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Failed to load investigation details.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id])

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!id) return
    if (resolutionStatus === 'RESOLVED' && outcome === 'PENDING') {
      setError('Outcome cannot be PENDING when Resolution Status is RESOLVED.')
      return
    }
    setSaving(true)
    setError(null)
    setSaveMessage(null)
    try {
      const res = await updateInvestigation(id, {
        notes:             notes.trim() || undefined,
        outcome,
        resolution_status: resolutionStatus,
      })
      setInv(res.investigation)
      setSaveMessage('Investigation updated successfully.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update investigation.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5 animate-fade-in max-w-4xl">
      <div className="flex items-center gap-3">
        <Link to="/investigations" className="btn-secondary text-xs">
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </Link>
        <div>
          <h2 className="text-sm font-semibold text-sentinel-textPrimary">Investigation #{id}</h2>
          <p className="text-xs text-slate-500">Investigation workflow and resolution</p>
          {responseVisible(import.meta.env.VITE_SENTINEL_RESPONSE, user?.role) && inv &&
            <Link className="text-sky-700 underline" to={`/response?case=${id}&account=${inv.SenderAccountNumber}`}>Fraud response</Link>}
        </div>
      </div>

      {error && <ApiError type="error" message={error} />}

      {loading ? (
        <Card>
          <CardBody className="flex items-center justify-center py-12">
            <Spinner />
          </CardBody>
        </Card>
      ) : !inv ? (
        <Card>
          <CardBody>
            <EmptyState
              icon={<Search className="w-8 h-8" />}
              title="Investigation not found"
              message={`No investigation found for ID #${id}.`}
            />
          </CardBody>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader
              title="Investigation Summary"
              subtitle={`Started ${inv.StartDate} by ${inv.InvestigatorName}`}
            />
            <CardBody>
              <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
                <div>
                  <dt className="text-slate-500 mb-1">Investigation ID</dt>
                  <dd className="font-mono text-sentinel-textPrimary font-semibold">#{inv.InvestigationID}</dd>
                </div>
                <div>
                  <dt className="text-slate-500 mb-1">Linked Alert</dt>
                  <dd className="font-mono">
                    <Link
                      to={`/alerts/${inv.AlertID}`}
                      className="text-sky-400 hover:text-sky-300 underline-offset-2 hover:underline"
                    >
                      #{inv.AlertID}
                    </Link>
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 mb-1">Linked Transaction</dt>
                  <dd className="font-mono">
                    <Link
                      to={`/transactions/${inv.TransactionID}`}
                      className="text-sky-400 hover:text-sky-300 underline-offset-2 hover:underline"
                    >
                      #{inv.TransactionID}
                    </Link>
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 mb-1">Resolution Status</dt>
                  <dd><Badge value={inv.ResolutionStatus} /></dd>
                </div>
                <div>
                  <dt className="text-slate-500 mb-1">Outcome</dt>
                  <dd><Badge value={inv.Outcome} /></dd>
                </div>
                <div>
                  <dt className="text-slate-500 mb-1">Resolution Date</dt>
                  <dd className="font-mono text-slate-200">{inv.ResolutionDate ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-slate-500 mb-1">Transaction Amount</dt>
                  <dd className="font-mono text-sentinel-textPrimary font-semibold">
                    ₹{Number(inv.Amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 mb-1">Sender Account</dt>
                  <dd className="font-mono text-slate-200">{inv.SenderAccountNumber}</dd>
                </div>
                <div>
                  <dt className="text-slate-500 mb-1">Alert Status</dt>
                  <dd><Badge value={inv.ReviewStatus} /></dd>
                </div>
                <div className="sm:col-span-2 md:col-span-3">
                  <dt className="text-slate-500 mb-1">Alert Reason</dt>
                  <dd className="text-slate-200">{inv.AlertReason}</dd>
                </div>
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Update Investigation"
              subtitle="Edit notes, resolution status, and outcome"
            />
            <CardBody>
              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="detail_resolution" className="block text-xs font-semibold text-sentinel-textPrimary mb-1.5">
                      Resolution Status
                    </label>
                    <select
                      id="detail_resolution"
                      value={resolutionStatus}
                      onChange={e => setResolutionStatus(e.target.value as ResolutionStatus)}
                      className="select"
                    >
                      {RESOLUTION_STATUSES.map(s => (
                        <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="detail_outcome" className="block text-xs font-semibold text-sentinel-textPrimary mb-1.5">
                      Outcome
                    </label>
                    <select
                      id="detail_outcome"
                      value={outcome}
                      onChange={e => setOutcome(e.target.value as InvestigationOutcome)}
                      className="select"
                    >
                      {OUTCOMES.map(o => (
                        <option key={o} value={o} disabled={resolutionStatus === 'RESOLVED' && o === 'PENDING'}>
                          {o.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="detail_notes" className="block text-xs font-semibold text-sentinel-textPrimary mb-1.5">
                    Investigation Notes
                  </label>
                  <textarea
                    id="detail_notes"
                    rows={4}
                    maxLength={1000}
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                    className="input resize-none"
                    placeholder="Enter findings, evidence reviewed, or resolution notes…"
                  />
                </div>
                <button type="submit" disabled={saving} className="btn-primary">
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving…' : 'Save Changes'}
                </button>
              </form>

              {saveMessage && (
                <div
                  role="status"
                  className="mt-4 flex items-center gap-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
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
