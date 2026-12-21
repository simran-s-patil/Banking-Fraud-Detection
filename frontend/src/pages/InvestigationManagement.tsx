/**
 * FORM 4 — Investigation Management
 * Purpose: Create and update fraud investigations linked to alerts.
 *
 * Section A — Create Investigation:
 *   alertId          — required positive integer
 *   investigatorName — required text, max 100 chars, letters/spaces/hyphens/dots
 *   notes            — optional textarea, max 1000 chars
 *
 * Section B — Update Investigation:
 *   investigationId  — required positive integer
 *   notes            — optional textarea, max 1000 chars
 *   outcome          — dropdown: PENDING / CONFIRMED_FRAUD / FALSE_POSITIVE / INCONCLUSIVE
 *   resolutionStatus — dropdown: OPEN / IN_PROGRESS / RESOLVED
 *   resolutionDate   — date (required only when resolutionStatus = RESOLVED)
 *   Business rule: if RESOLVED, outcome must NOT be PENDING
 *
 * API routes:
 *   GET   /api/v1/investigations
 *   POST  /api/v1/investigations
 *   PATCH /api/v1/investigations/:id
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Save, RotateCcw, Search as SearchIcon, CheckCircle2 } from 'lucide-react'
import { useFormValidation } from '../hooks/useFormValidation'
import {
  requiredPositiveInteger,
  investigatorName,
  optionalString,
  requiredSelect,
} from '../lib/validators'
import {
  FormField,
  FormSection,
} from '../components/forms/FormField'
import { Card, CardHeader, CardBody } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import ApiError from '../components/ui/ApiError'
import EmptyState from '../components/ui/EmptyState'
import { Spinner } from '../components/ui/Spinner'
import {
  createInvestigation,
  fetchInvestigations,
  updateInvestigation,
} from '../api/investigations'
import type {
  Investigation,
  InvestigationOutcome,
  ResolutionStatus,
} from '../types/api'

// ── Enum values from database schema ────────────────────────────────────
const OUTCOMES = [
  { value: 'PENDING',          label: 'Pending' },
  { value: 'CONFIRMED_FRAUD',  label: 'Confirmed Fraud' },
  { value: 'FALSE_POSITIVE',   label: 'False Positive' },
  { value: 'INCONCLUSIVE',     label: 'Inconclusive' },
]

const RESOLUTION_STATUSES = [
  { value: 'OPEN',        label: 'Open' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'RESOLVED',    label: 'Resolved' },
]

// ── Form A: Create ───────────────────────────────────────────────────────
type CreateForm = {
  alertId:          string
  investigatorName: string
  notes:            string
}

const CREATE_INITIAL: CreateForm = { alertId: '', investigatorName: '', notes: '' }

// ── Form B: Update ───────────────────────────────────────────────────────
type UpdateForm = {
  investigationId:  string
  notes:            string
  outcome:          string
  resolutionStatus: string
  resolutionDate:   string
}

const UPDATE_INITIAL: UpdateForm = {
  investigationId:  '',
  notes:            '',
  outcome:          'PENDING',
  resolutionStatus: 'OPEN',
  resolutionDate:   '',
}

export default function InvestigationManagement() {
  // Create form
  const create = useFormValidation<CreateForm>(CREATE_INITIAL, {
    alertId:          requiredPositiveInteger('Alert ID'),
    investigatorName: investigatorName(),
    notes:            optionalString('Notes', 1000),
  })

  // Update form — dynamic rules (resolutionDate required when RESOLVED)
  const upd = useFormValidation<UpdateForm>(UPDATE_INITIAL, {
    investigationId: requiredPositiveInteger('Investigation ID'),
    notes:           optionalString('Notes', 1000),
    resolutionStatus: requiredSelect('resolution status'),
    resolutionDate: (val, all) => {
      if (all.resolutionStatus !== 'RESOLVED') return undefined
      if (!val.trim()) return 'Resolution Date is required when status is RESOLVED.'
      return undefined
    },
    // Business rule: RESOLVED requires a non-PENDING outcome
    outcome: (val, all) => {
      const base = requiredSelect('outcome')(val)
      if (base) return base
      if (all.resolutionStatus === 'RESOLVED' && val === 'PENDING')
        return 'Outcome cannot be PENDING when Resolution Status is RESOLVED.'
      return undefined
    },
  })

  const [investigations, setInvestigations] = useState<Investigation[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const [listError, setListError] = useState<string | null>(null)

  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [createdInv, setCreatedInv] = useState<Investigation | null>(null)

  const [updating, setUpdating] = useState(false)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [updatedInv, setUpdatedInv] = useState<Investigation | null>(null)

  async function loadInvestigations() {
    setLoadingList(true)
    setListError(null)
    try {
      const data = await fetchInvestigations({ limit: 50 })
      setInvestigations(data.investigations)
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Failed to load investigations.')
      setInvestigations([])
    } finally {
      setLoadingList(false)
    }
  }

  useEffect(() => {
    void loadInvestigations()
  }, [])

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    if (!create.validate()) return
    setCreating(true)
    setCreateError(null)
    setCreatedInv(null)
    try {
      const res = await createInvestigation({
        alert_id:          Number(create.values.alertId),
        investigator_name: create.values.investigatorName.trim(),
        notes:             create.values.notes.trim() || undefined,
      })
      setCreatedInv(res.investigation)
      create.handleReset()
      await loadInvestigations()
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create investigation.')
    } finally {
      setCreating(false)
    }
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault()
    if (!upd.validate()) return
    setUpdating(true)
    setUpdateError(null)
    setUpdatedInv(null)
    try {
      const res = await updateInvestigation(Number(upd.values.investigationId), {
        notes:             upd.values.notes.trim() || undefined,
        outcome:           upd.values.outcome as InvestigationOutcome,
        resolution_status: upd.values.resolutionStatus as ResolutionStatus,
      })
      setUpdatedInv(res.investigation)
      await loadInvestigations()
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Failed to update investigation.')
    } finally {
      setUpdating(false)
    }
  }

  // Helper: field input props with error styling
  function createInputProps(name: keyof CreateForm) {
    return {
      value:    create.values[name],
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        create.handleChange(name, e.target.value),
      onBlur:   () => create.handleBlur(name),
      id:       `create_${name}`,
      'aria-describedby': create.errors[name] ? `create_${name}-error` : undefined,
      className: `input ${create.errors[name] && create.touched[name] ? 'border-red-500/70 focus:ring-red-500/40' : ''}`,
    }
  }

  function updInputProps(name: keyof UpdateForm) {
    return {
      value:    upd.values[name],
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
      ) => upd.handleChange(name, e.target.value),
      onBlur:   () => upd.handleBlur(name),
      id:       `upd_${name}`,
      'aria-describedby': upd.errors[name] ? `upd_${name}-error` : undefined,
      className: `input ${upd.errors[name] && upd.touched[name] ? 'border-red-500/70 focus:ring-red-500/40' : ''}`,
    }
  }

  const isResolved = upd.values.resolutionStatus === 'RESOLVED'
  const createNotesCount = create.values.notes.length
  const updNotesCount    = upd.values.notes.length

  return (
    <div className="space-y-4 animate-fade-in max-w-7xl">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-sentinel-primaryTint border border-sky-200">
            <SearchIcon className="w-4 h-4 text-sentinel-primary" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-sentinel-textPrimary">Forensic Investigations &amp; Case Dossier</h2>
            <p className="text-xs text-sentinel-textSecondary">
              Create new investigations from alerts and update existing investigation outcomes
            </p>
          </div>
        </div>
        <span className="font-mono text-xs text-sentinel-textSecondary">
          {investigations.length} active case{investigations.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Two-Column Stitch Layout: Left 7 Cols Case Stream, Right 5 Cols Create/Update Dossier */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      <div className="xl:col-span-7">
      {/* ── Active Investigations Case Stream ─────────────────────── */}
      <Card>
        <CardHeader
          title="Investigation Case Stream"
          subtitle={loadingList ? 'Loading…' : `${investigations.length} investigation${investigations.length === 1 ? '' : 's'}`}
        />
        <CardBody className="p-0">
          {listError && (
            <div className="p-4">
              <ApiError type="error" message={listError} />
            </div>
          )}
          {loadingList ? (
            <div className="flex items-center justify-center py-8">
              <Spinner />
            </div>
          ) : investigations.length === 0 ? (
            <EmptyState
              icon={<SearchIcon className="w-7 h-7" />}
              title="No investigations found"
              message="Create a new investigation from an open fraud alert in the right panel."
            />
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Alert</th>
                    <th>Investigator</th>
                    <th>Start Date</th>
                    <th>Status</th>
                    <th>Outcome</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {investigations.map(inv => (
                    <tr key={inv.InvestigationID}>
                      <td className="font-mono whitespace-nowrap">
                        <Link
                          to={`/investigations/${inv.InvestigationID}`}
                          className="text-sentinel-primary hover:text-sentinel-primaryHover font-medium underline-offset-2 hover:underline"
                        >
                          #{inv.InvestigationID}
                        </Link>
                      </td>
                      <td className="font-mono whitespace-nowrap">
                        <Link
                          to={`/alerts/${inv.AlertID}`}
                          className="text-sentinel-textPrimary hover:text-sentinel-primary underline-offset-2 hover:underline"
                        >
                          #{inv.AlertID}
                        </Link>
                      </td>
                      <td className="text-sentinel-textPrimary">{inv.InvestigatorName}</td>
                      <td className="font-mono text-xs text-sentinel-textSecondary whitespace-nowrap">
                        {inv.StartDate}
                      </td>
                      <td className="whitespace-nowrap">
                        <Badge value={inv.ResolutionStatus} />
                      </td>
                      <td className="whitespace-nowrap">
                        <Badge value={inv.Outcome} />
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            upd.handleChange('investigationId', String(inv.InvestigationID))
                            upd.handleChange('resolutionStatus', inv.ResolutionStatus)
                            upd.handleChange('outcome', inv.Outcome)
                            upd.handleChange('notes', inv.Notes ?? '')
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

      <div className="xl:col-span-5 space-y-5">

      {/* ── FORM A: Create Investigation ──────────────────────────── */}
      <Card>
        <CardHeader
          title="Create Investigation"
          subtitle="Open a new investigation for an existing fraud alert"
        />
        <CardBody>
          <form
            onSubmit={handleCreate}
            noValidate
            aria-label="Create Investigation Form"
            className="space-y-6"
          >
            <FormSection title="Investigation Details" subtitle="All starred fields are required">
              <FormField
                id="create_alertId"
                label="Alert ID"
                required
                error={create.touched.alertId ? create.errors.alertId : undefined}
                hint="The Fraud_Alert.AlertID to investigate"
              >
                <input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="e.g. 7"
                  {...createInputProps('alertId')}
                />
              </FormField>

              <FormField
                id="create_investigatorName"
                label="Investigator Name"
                required
                error={create.touched.investigatorName ? create.errors.investigatorName : undefined}
                hint="Letters, spaces, hyphens and dots — max 100 characters"
              >
                <input
                  type="text"
                  maxLength={100}
                  placeholder="e.g. Priya Sharma"
                  autoComplete="name"
                  {...createInputProps('investigatorName')}
                />
              </FormField>
            </FormSection>

            {/* Notes — full width */}
            <div className="space-y-1.5">
              <label htmlFor="create_notes" className="block text-xs font-semibold text-sentinel-textPrimary">
                Initial Notes
                <span className="ml-2 font-normal text-sentinel-textSecondary">(optional, max 1000 characters)</span>
              </label>
              <textarea
                id="create_notes"
                rows={3}
                maxLength={1000}
                placeholder="Add any initial observations or context for this investigation…"
                aria-describedby={
                  create.errors.notes && create.touched.notes
                    ? 'create_notes-error'
                    : 'create_notes-count'
                }
                className={`input resize-none ${create.errors.notes && create.touched.notes ? 'border-risk-critical' : ''}`}
                value={create.values.notes}
                onChange={e => create.handleChange('notes', e.target.value)}
                onBlur={() => create.handleBlur('notes')}
              />
              <div className="flex justify-between">
                {create.errors.notes && create.touched.notes ? (
                  <p id="create_notes-error" role="alert" className="text-xs text-risk-critical">
                    ⚠ {create.errors.notes}
                  </p>
                ) : <span />}
                <p
                  id="create_notes-count"
                  className={`text-xs tabular-nums ${createNotesCount > 950 ? 'text-risk-warning' : 'text-sentinel-textSecondary'}`}
                  aria-live="polite"
                >
                  {createNotesCount}/1000
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2 border-t border-sentinel-borderDefault">
              <button type="submit" disabled={creating} className="btn-primary">
                <Plus className="w-3.5 h-3.5" />
                {creating ? 'Creating…' : 'Create Investigation'}
              </button>
              <button
                type="button"
                onClick={() => { create.handleReset(); setCreateError(null); setCreatedInv(null) }}
                className="btn-secondary"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </form>

          {createError && (
            <div className="mt-4">
              <ApiError type="error" message={createError} />
            </div>
          )}

          {createdInv && (
            <div
              role="status"
              className="mt-4 flex items-center gap-2.5 p-3 rounded-lg bg-risk-clearBg border border-risk-clearBorder text-xs text-risk-clear"
            >
              <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-risk-clear" />
              <span>
                Created investigation{' '}
                <Link
                  to={`/investigations/${createdInv.InvestigationID}`}
                  className="font-mono font-semibold underline"
                >
                  #{createdInv.InvestigationID}
                </Link>{' '}
                for Alert <strong className="font-mono">#{createdInv.AlertID}</strong>.
              </span>
            </div>
          )}
        </CardBody>
      </Card>

      {/* ── FORM B: Update Investigation ──────────────────────────── */}
      <Card>
        <CardHeader
          title="Update Investigation"
          subtitle="Update notes, outcome and resolution status of an existing investigation"
        />
        <CardBody>
          {/* Business rule callout */}
          <div className="mb-5 p-3 rounded-lg bg-navy-800 border border-slate-700/40">
            <p className="text-xs font-semibold text-slate-400 mb-1">Database constraints (enforced by form):</p>
            <ul className="text-xs text-slate-500 space-y-0.5 list-disc list-inside">
              <li>Resolution Status = RESOLVED requires a non-PENDING Outcome.</li>
              <li>Resolution Status = RESOLVED requires a Resolution Date.</li>
              <li>Resolution Date is hidden unless Status is RESOLVED.</li>
            </ul>
          </div>

          <form
            onSubmit={handleUpdate}
            noValidate
            aria-label="Update Investigation Form"
            className="space-y-6"
          >
            <FormSection title="Investigation Reference" subtitle="Identify the investigation to update">
              <FormField
                id="upd_investigationId"
                label="Investigation ID"
                required
                error={upd.touched.investigationId ? upd.errors.investigationId : undefined}
                hint="Investigation.InvestigationID from the database"
              >
                <input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="e.g. 3"
                  {...updInputProps('investigationId')}
                />
              </FormField>

              <FormField
                id="upd_resolutionStatus"
                label="Resolution Status"
                required
                error={upd.touched.resolutionStatus ? upd.errors.resolutionStatus : undefined}
              >
                <select
                  value={upd.values.resolutionStatus}
                  onChange={e => upd.handleChange('resolutionStatus', e.target.value)}
                  onBlur={() => upd.handleBlur('resolutionStatus')}
                  id="upd_resolutionStatus"
                  className={`select ${upd.errors.resolutionStatus && upd.touched.resolutionStatus ? 'border-red-500/70' : ''}`}
                >
                  {RESOLUTION_STATUSES.map(s => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </FormField>

              <FormField
                id="upd_outcome"
                label="Outcome"
                required
                error={upd.touched.outcome ? upd.errors.outcome : undefined}
                hint={isResolved ? 'Cannot be PENDING when status is RESOLVED' : undefined}
              >
                <select
                  value={upd.values.outcome}
                  onChange={e => upd.handleChange('outcome', e.target.value)}
                  onBlur={() => upd.handleBlur('outcome')}
                  id="upd_outcome"
                  className={`select ${upd.errors.outcome && upd.touched.outcome ? 'border-red-500/70' : ''}`}
                >
                  {OUTCOMES.map(o => (
                    <option
                      key={o.value}
                      value={o.value}
                      disabled={isResolved && o.value === 'PENDING'}
                    >
                      {o.label}
                      {isResolved && o.value === 'PENDING' ? ' (not allowed when resolved)' : ''}
                    </option>
                  ))}
                </select>
              </FormField>

              {/* Resolution Date — only when RESOLVED */}
              {isResolved && (
                <FormField
                  id="upd_resolutionDate"
                  label="Resolution Date"
                  required
                  error={upd.touched.resolutionDate ? upd.errors.resolutionDate : undefined}
                  hint="Required when Resolution Status is RESOLVED"
                >
                  <input
                    type="date"
                    max={new Date().toISOString().split('T')[0]}
                    value={upd.values.resolutionDate}
                    onChange={e => upd.handleChange('resolutionDate', e.target.value)}
                    onBlur={() => upd.handleBlur('resolutionDate')}
                    id="upd_resolutionDate"
                    className={`input ${upd.errors.resolutionDate && upd.touched.resolutionDate ? 'border-red-500/70' : ''}`}
                  />
                </FormField>
              )}
            </FormSection>

            {/* Notes — full width */}
            <div className="space-y-1.5">
              <label htmlFor="upd_notes" className="block text-xs font-semibold text-sentinel-textPrimary">
                Updated Notes
                <span className="ml-2 font-normal text-sentinel-textSecondary">(optional, max 1000 characters)</span>
              </label>
              <textarea
                id="upd_notes"
                rows={3}
                maxLength={1000}
                placeholder="Add findings, evidence reviewed, or resolution summary…"
                aria-describedby={
                  upd.errors.notes && upd.touched.notes
                    ? 'upd_notes-error'
                    : 'upd_notes-count'
                }
                className={`input resize-none ${upd.errors.notes && upd.touched.notes ? 'border-risk-critical' : ''}`}
                value={upd.values.notes}
                onChange={e => upd.handleChange('notes', e.target.value)}
                onBlur={() => upd.handleBlur('notes')}
              />
              <div className="flex justify-between">
                {upd.errors.notes && upd.touched.notes ? (
                  <p id="upd_notes-error" role="alert" className="text-xs text-risk-critical">
                    ⚠ {upd.errors.notes}
                  </p>
                ) : <span />}
                <p
                  id="upd_notes-count"
                  className={`text-xs tabular-nums ${updNotesCount > 950 ? 'text-risk-warning' : 'text-sentinel-textSecondary'}`}
                  aria-live="polite"
                >
                  {updNotesCount}/1000
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2 border-t border-sentinel-borderDefault">
              <button type="submit" disabled={updating} className="btn-primary">
                <Save className="w-3.5 h-3.5" />
                {updating ? 'Saving…' : 'Save Changes'}
              </button>
              <button
                type="button"
                onClick={() => { upd.handleReset(); setUpdateError(null); setUpdatedInv(null) }}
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

          {updatedInv && (
            <div
              role="status"
              className="mt-4 flex items-center gap-2.5 p-3 rounded-lg bg-risk-clearBg border border-risk-clearBorder text-xs text-risk-clear"
            >
              <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-risk-clear" />
              <span>
                Updated investigation{' '}
                <Link
                  to={`/investigations/${updatedInv.InvestigationID}`}
                  className="font-mono font-semibold underline"
                >
                  #{updatedInv.InvestigationID}
                </Link>{' '}
                — Status: <strong className="font-mono">{updatedInv.ResolutionStatus}</strong>, Outcome:{' '}
                <strong className="font-mono">{updatedInv.Outcome}</strong>.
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
