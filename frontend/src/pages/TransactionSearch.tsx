/**
 * Transaction Monitoring & Forensic Ledger
 * Connected to GET /api/v1/transactions with multi-criteria filtering and pagination.
 */
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Search, RotateCcw, ArrowLeftRight, ChevronLeft, ChevronRight, Cpu, CheckCircle2 } from 'lucide-react'
import { useFormValidation } from '../hooks/useFormValidation'
import {
  positiveIntegerOrEmpty,
  nonNegativeNumberOrEmpty,
  requiredIntegerInRange,
  dateNotBefore,
} from '../lib/validators'
import { FormField } from '../components/forms/FormField'
import { Card, CardHeader, CardBody } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import ApiError from '../components/ui/ApiError'
import EmptyState from '../components/ui/EmptyState'
import { Spinner } from '../components/ui/Spinner'
import { fetchTransactions, type TransactionSearchParams } from '../api/transactions'
import {
  fetchScoringModels,
  runBatchScoring,
  type ScoringModelInfo,
  type ScoringRunResponse,
} from '../api/scoring'
import type { Transaction } from '../types/api'

type TxnSearchForm = {
  transactionId:   string
  accountNumber:   string
  dateFrom:        string
  dateTo:          string
  minAmount:       string
  maxAmount:       string
  riskStatus:      string
  fraudPrediction: string
  transactionType: string
  limit:           string
}

const INITIAL: TxnSearchForm = {
  transactionId:   '',
  accountNumber:   '',
  dateFrom:        '',
  dateTo:          '',
  minAmount:       '',
  maxAmount:       '',
  riskStatus:      '',
  fraudPrediction: '',
  transactionType: '',
  limit:           '25',
}

const RULES = {
  transactionId: positiveIntegerOrEmpty('Transaction ID'),
  accountNumber: positiveIntegerOrEmpty('Account Number'),
  dateTo: (val: string, all: TxnSearchForm) =>
    dateNotBefore(() => all.dateFrom, 'End Date')(val),
  minAmount: nonNegativeNumberOrEmpty('Minimum Amount'),
  maxAmount: (val: string, all: TxnSearchForm) => {
    const baseErr = nonNegativeNumberOrEmpty('Maximum Amount')(val)
    if (baseErr) return baseErr
    if (val.trim() && all.minAmount.trim() && Number(val) < Number(all.minAmount)) {
      return 'Maximum Amount must be greater than or equal to Minimum Amount.'
    }
    return undefined
  },
  limit: requiredIntegerInRange('Page Size', 1, 500),
}

export default function TransactionSearch() {
  const [searchParams] = useSearchParams()
  const initialAcct = searchParams.get('account_number')?.trim() ?? ''
  const initialForm: TxnSearchForm = initialAcct
    ? { ...INITIAL, accountNumber: initialAcct }
    : INITIAL
  const initialQuery: TransactionSearchParams = initialAcct && /^\d+$/.test(initialAcct)
    ? { account_number: Number(initialAcct), limit: 25, offset: 0 }
    : { limit: 25, offset: 0 }

  const { values, errors, touched, handleChange, handleBlur, handleReset, validate } =
    useFormValidation<TxnSearchForm>(initialForm, RULES)

  const [results, setResults] = useState<Transaction[]>([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [pageSize, setPageSize] = useState(25)
  const [activeParams, setActiveParams] = useState<TransactionSearchParams>(initialQuery)
  const [loading, setLoading] = useState(true)
  const [apiError, setApiError] = useState<string | null>(null)
  const [hasSearched, setHasSearched] = useState(Boolean(initialAcct))

  const [models, setModels] = useState<ScoringModelInfo[]>([])
  const [selectedModel, setSelectedModel] = useState<string>('')
  const [batchSize, setBatchSize] = useState<string>('50')
  const [scoring, setScoring] = useState(false)
  const [scoringError, setScoringError] = useState<string | null>(null)
  const [scoringResult, setScoringResult] = useState<ScoringRunResponse | null>(null)

  async function loadTransactions(params: TransactionSearchParams) {
    setLoading(true)
    setApiError(null)
    try {
      const data = await fetchTransactions(params)
      setResults(data.transactions)
      setTotal(data.total ?? data.transactions.length)
      setOffset(data.offset ?? params.offset ?? 0)
      setPageSize(data.limit ?? params.limit ?? 25)
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to load transactions.')
      setResults([])
      setTotal(0)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadTransactions(initialQuery)
    void fetchScoringModels()
      .then(data => {
        setModels(data.models)
        setSelectedModel(data.default_model_key || data.models[0]?.model_key || '')
      })
      .catch(() => {
        // Scoring models unavailable is non-fatal for table browsing
      })
  }, [])

  async function handleRunScoringBatch() {
    const parsedLimit = Number(batchSize)
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 500) {
      setScoringError('Batch size must be a whole number between 1 and 500.')
      return
    }
    setScoring(true)
    setScoringError(null)
    setScoringResult(null)
    try {
      const res = await runBatchScoring({
        model_key: selectedModel || undefined,
        limit: parsedLimit,
        rescore: false,
        auto_create_alerts: true,
      })
      setScoringResult(res)
      await loadTransactions(activeParams)
    } catch (err) {
      setScoringError(err instanceof Error ? err.message : 'Failed to run ML scoring batch.')
    } finally {
      setScoring(false)
    }
  }

  function buildParams(nextOffset: number): TransactionSearchParams {
    return {
      transaction_id:   values.transactionId ? Number(values.transactionId) : undefined,
      account_number:   values.accountNumber ? Number(values.accountNumber) : undefined,
      date_from:        values.dateFrom || undefined,
      date_to:          values.dateTo || undefined,
      min_amount:       values.minAmount ? Number(values.minAmount) : undefined,
      max_amount:       values.maxAmount ? Number(values.maxAmount) : undefined,
      risk_status:      values.riskStatus || undefined,
      fraud_prediction: values.fraudPrediction || undefined,
      transaction_type: values.transactionType || undefined,
      limit:            Number(values.limit),
      offset:           nextOffset,
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!validate()) return
    setHasSearched(true)
    const params = buildParams(0)
    setActiveParams(params)
    void loadTransactions(params)
  }

  function handleFormReset() {
    handleReset()
    setHasSearched(false)
    const params = { limit: 25, offset: 0 }
    setActiveParams(params)
    void loadTransactions(params)
  }

  function handlePageChange(nextOffset: number) {
    const params = { ...activeParams, offset: nextOffset }
    setActiveParams(params)
    void loadTransactions(params)
  }

  const fieldProps = (name: keyof TxnSearchForm) => ({
    value:    values[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      handleChange(name, e.target.value),
    onBlur:   () => handleBlur(name),
    id:       name,
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
    className: `input ${errors[name] && touched[name] ? 'border-risk-critical focus:ring-risk-critical/25' : ''}`,
  })

  const currentPage = Math.floor(offset / Math.max(1, pageSize)) + 1
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)))
  const rangeStart = total === 0 ? 0 : offset + 1
  const rangeEnd = offset + results.length

  return (
    <div className="space-y-4 animate-fade-in max-w-7xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-sentinel-primaryTint border border-sky-200">
            <ArrowLeftRight className="w-4 h-4 text-sentinel-primary" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-sentinel-textPrimary">Transaction Monitoring &amp; Forensic Ledger</h2>
            <p className="text-xs text-sentinel-textSecondary">
              Search and filter live MySQL transactions with server-side pagination and ML scoring
            </p>
          </div>
        </div>
        <span className="font-mono text-xs text-sentinel-textSecondary">
          {total.toLocaleString('en-IN')} matching records
        </span>
      </div>

      {/* Compact Horizontal Filter Toolbar */}
      <Card>
        <CardBody className="p-4">
          <form
            onSubmit={handleSubmit}
            noValidate
            aria-label="Transaction Search Form"
            className="space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
              <FormField
                id="transactionId"
                label="Transaction ID"
                error={touched.transactionId ? errors.transactionId : undefined}
              >
                <input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="e.g. 10042"
                  {...fieldProps('transactionId')}
                />
              </FormField>

              <FormField
                id="accountNumber"
                label="Account Number"
                error={touched.accountNumber ? errors.accountNumber : undefined}
              >
                <input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="e.g. 100000000200"
                  {...fieldProps('accountNumber')}
                />
              </FormField>

              <FormField
                id="transactionType"
                label="Channel"
                error={touched.transactionType ? errors.transactionType : undefined}
              >
                <select {...fieldProps('transactionType')} className="select">
                  <option value="">All Types</option>
                  <option value="P2P_UPI">P2P / UPI</option>
                  <option value="CNP_ECOM">CNP / E-Commerce</option>
                </select>
              </FormField>

              <FormField
                id="riskStatus"
                label="Risk Status"
                error={touched.riskStatus ? errors.riskStatus : undefined}
              >
                <select {...fieldProps('riskStatus')} className="select">
                  <option value="">All Risk Levels</option>
                  <option value="NOT_SCORED">NOT SCORED</option>
                  <option value="LOW">LOW</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                </select>
              </FormField>

              <FormField
                id="fraudPrediction"
                label="ML Prediction"
                error={touched.fraudPrediction ? errors.fraudPrediction : undefined}
              >
                <select {...fieldProps('fraudPrediction')} className="select">
                  <option value="">All Predictions</option>
                  <option value="LEGITIMATE">LEGITIMATE</option>
                  <option value="FRAUDULENT">FRAUDULENT</option>
                </select>
              </FormField>

              <FormField
                id="dateFrom"
                label="From Date"
                error={touched.dateFrom ? errors.dateFrom : undefined}
              >
                <input
                  type="date"
                  max={values.dateTo || undefined}
                  {...fieldProps('dateFrom')}
                />
              </FormField>

              <FormField
                id="dateTo"
                label="To Date"
                error={touched.dateTo ? errors.dateTo : undefined}
              >
                <input
                  type="date"
                  min={values.dateFrom || undefined}
                  {...fieldProps('dateTo')}
                />
              </FormField>

              <FormField
                id="minAmount"
                label="Min Amount (₹)"
                error={touched.minAmount ? errors.minAmount : undefined}
              >
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  {...fieldProps('minAmount')}
                />
              </FormField>

              <FormField
                id="maxAmount"
                label="Max Amount (₹)"
                error={touched.maxAmount ? errors.maxAmount : undefined}
              >
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="100000.00"
                  {...fieldProps('maxAmount')}
                />
              </FormField>

              <FormField
                id="limit"
                label="Rows / Page"
                required
                error={touched.limit ? errors.limit : undefined}
              >
                <input
                  type="number"
                  min="1"
                  max="500"
                  step="1"
                  {...fieldProps('limit')}
                />
              </FormField>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-sentinel-borderSubtle">
              <button type="submit" className="btn-primary">
                <Search className="w-3.5 h-3.5" />
                Search Transactions
              </button>
              <button type="button" onClick={handleFormReset} className="btn-secondary">
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              <span className="text-xs text-sentinel-textSecondary ml-auto">
                Showing real MySQL ledger records
              </span>
            </div>
          </form>
        </CardBody>
      </Card>

      {/* Compact ML Scoring Bar */}
      <Card>
        <CardBody className="p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-sentinel-textPrimary">
              <Cpu className="w-4 h-4 text-sentinel-primary" />
              <span>Batch ML Scoring</span>
            </div>
            <select
              id="scoring_model"
              aria-label="Model Artifact"
              value={selectedModel}
              onChange={e => setSelectedModel(e.target.value)}
              disabled={scoring || models.length === 0}
              className="select h-8 text-xs w-72"
            >
              {models.length === 0 ? (
                <option value="">Loading models…</option>
              ) : (
                models.map(m => (
                  <option key={m.model_key} value={m.model_key}>
                    {m.display_name} (thr={m.threshold.toFixed(2)})
                  </option>
                ))
              )}
            </select>
            <input
              id="scoring_batch_size"
              aria-label="Batch Size"
              type="number"
              min="1"
              max="500"
              step="1"
              value={batchSize}
              onChange={e => setBatchSize(e.target.value)}
              disabled={scoring}
              className="input h-8 text-xs w-24 font-mono"
            />
            <button
              type="button"
              onClick={handleRunScoringBatch}
              disabled={scoring || models.length === 0}
              className="btn-primary h-8 text-xs"
            >
              <Cpu className="w-3.5 h-3.5" />
              {scoring ? 'Scoring Batch…' : 'Score Unscored Batch'}
            </button>
          </div>
          {scoringError && <ApiError type="error" message={scoringError} />}
          {scoringResult && (
            <div
              role="status"
              className="flex items-center gap-2.5 p-2.5 rounded-lg bg-risk-clearBg border border-risk-clearBorder text-xs text-risk-clear"
            >
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>
                Scored <strong>{scoringResult.scored_count}</strong> transaction{scoringResult.scored_count === 1 ? '' : 's'}:{' '}
                <strong>{scoringResult.fraudulent_count}</strong> fraudulent,{' '}
                <strong>{scoringResult.legitimate_count}</strong> legitimate,{' '}
                <strong>{scoringResult.alerts_created}</strong> alert{scoringResult.alerts_created === 1 ? '' : 's'} created.
              </span>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={hasSearched ? 'Filtered Transactions' : 'Recent Transactions'}
          subtitle={
            loading
              ? 'Loading…'
              : `Showing ${rangeStart}–${rangeEnd} of ${total.toLocaleString('en-IN')} matching transaction${total === 1 ? '' : 's'}`
          }
          action={
            total > pageSize ? (
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  disabled={loading || offset === 0}
                  onClick={() => handlePageChange(Math.max(0, offset - pageSize))}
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
                  disabled={loading || offset + results.length >= total}
                  onClick={() => handlePageChange(offset + pageSize)}
                  className="btn-secondary h-7 px-2.5 text-xs"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : null
          }
        />
        <CardBody className="p-0">
          {apiError && (
            <div className="p-4">
              <ApiError type="error" message={apiError} />
            </div>
          )}
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Spinner />
            </div>
          ) : results.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<ArrowLeftRight className="w-8 h-8" />}
                title="No matching transactions"
                message="Try adjusting your search criteria, date range, or amount bounds."
              />
            </div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Timestamp</th>
                    <th>Channel</th>
                    <th>Sender</th>
                    <th>Counterparty / Merchant</th>
                    <th className="text-right">Amount</th>
                    <th>Status</th>
                    <th className="text-right">Fraud Score</th>
                    <th>Prediction</th>
                    <th>Risk</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map(txn => (
                    <tr key={txn.TransactionID}>
                      <td className="font-mono">
                        <Link
                          to={`/transactions/${txn.TransactionID}`}
                          className="text-sentinel-primary hover:text-sentinel-primaryHover font-medium underline-offset-2 hover:underline"
                        >
                          #{txn.TransactionID}
                        </Link>
                      </td>
                      <td className="font-mono text-xs text-sentinel-textSecondary whitespace-nowrap">
                        {new Date(txn.TransactionTimestamp).toLocaleString()}
                      </td>
                      <td className="text-xs font-medium text-sentinel-textSecondary whitespace-nowrap">
                        {txn.TransactionTypeName ?? `Type #${txn.TransactionTypeID}`}
                      </td>
                      <td className="font-mono text-xs text-sentinel-textPrimary">
                        {txn.SenderAccountNumber}
                      </td>
                      <td className="text-xs text-sentinel-textSecondary max-w-[200px] truncate">
                        {txn.MerchantName ?? txn.ReceiverUPIID ?? txn.ReceiverAccountNumber ?? '—'}
                      </td>
                      <td className="text-right font-mono text-sentinel-textPrimary font-medium tabular-nums whitespace-nowrap">
                        ₹{Number(txn.Amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td>
                        <Badge value={txn.Status} />
                      </td>
                      <td className="text-right font-mono text-xs text-sentinel-textPrimary tabular-nums">
                        {txn.FraudScore !== null ? Number(txn.FraudScore).toFixed(4) : '—'}
                      </td>
                      <td>
                        {txn.FraudPrediction
                          ? <Badge value={txn.FraudPrediction} />
                          : <span className="text-xs text-sentinel-textMuted">—</span>}
                      </td>
                      <td>
                        <Badge value={txn.RiskStatus} />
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
  )
}
