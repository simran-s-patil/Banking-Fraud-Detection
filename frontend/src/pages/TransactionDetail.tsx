import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ArrowLeft, ArrowLeftRight, Cpu, CheckCircle2, Network } from 'lucide-react'
import { Card, CardHeader, CardBody } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import EmptyState from '../components/ui/EmptyState'
import ApiError from '../components/ui/ApiError'
import { Spinner } from '../components/ui/Spinner'
import { fetchTransactionDetail } from '../api/transactions'
import {
  fetchHybridTransactionAssessment,
  type HybridTransactionAssessment,
} from '../api/graph'
import {
  fetchScoringModels,
  scoreSingleTransaction,
  type ScoringModelInfo,
} from '../api/scoring'
import type { Transaction, TransactionHistoryItem } from '../types/api'
import TransactionExplainability from '../components/explainability/TransactionExplainability'

export default function TransactionDetail() {
  const { id } = useParams<{ id: string }>()
  const [txn, setTxn] = useState<Transaction | null>(null)
  const [history, setHistory] = useState<TransactionHistoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [models, setModels] = useState<ScoringModelInfo[]>([])
  const [selectedModel, setSelectedModel] = useState<string>('')
  const [scoring, setScoring] = useState(false)
  const [scoreNotice, setScoreNotice] = useState<string | null>(null)
  const [hybrid, setHybrid] = useState<HybridTransactionAssessment | null>(null)

  async function loadDetail(txnId: string) {
    setLoading(true)
    setError(null)
    try {
      const [data, hyb] = await Promise.all([
        fetchTransactionDetail(txnId),
        fetchHybridTransactionAssessment(txnId).catch(() => null),
      ])
      setTxn(data.transaction)
      setHistory(data.history)
      setHybrid(hyb)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load transaction details.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!id) return
    void loadDetail(id)
    void fetchScoringModels()
      .then(data => {
        setModels(data.models)
        setSelectedModel(data.default_model_key || data.models[0]?.model_key || '')
      })
      .catch(() => {})
  }, [id])

  async function handleScoreTransaction() {
    if (!txn) return
    const isAlreadyScored = txn.RiskStatus !== 'NOT_SCORED'
    setScoring(true)
    setError(null)
    setScoreNotice(null)
    try {
      const res = await scoreSingleTransaction(txn.TransactionID, {
        model_key: selectedModel || undefined,
        rescore: isAlreadyScored,
        auto_create_alerts: true,
      })
      await loadDetail(String(txn.TransactionID))
      const item = res.results[0]
      if (item) {
        setScoreNotice(
          `Scored ${item.fraud_prediction} (${item.risk_status}, score=${item.fraud_score.toFixed(4)})${item.alert_id ? ` · Alert #${item.alert_id}` : ''}.`,
        )
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to score transaction.')
    } finally {
      setScoring(false)
    }
  }

  return (
    <div className="space-y-5 animate-fade-in max-w-7xl">
      <div className="flex items-center gap-3">
        <Link to="/transactions" className="btn-secondary text-xs">
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </Link>
        <div>
          <h2 className="text-sm font-semibold text-sentinel-textPrimary">Transaction #{id}</h2>
          <p className="text-xs text-sentinel-textSecondary">
            Forensic transaction dossier, channel metadata, ML risk score, and sender history
          </p>
        </div>
      </div>

      {error && <ApiError type="error" message={error} />}

      {loading ? (
        <Card>
          <CardBody className="flex items-center justify-center py-12">
            <Spinner />
          </CardBody>
        </Card>
      ) : !txn ? (
        <Card>
          <CardBody>
            <EmptyState
              icon={<ArrowLeftRight className="w-8 h-8" />}
              title="Transaction not found"
              message={`No transaction record found for ID #${id}.`}
            />
          </CardBody>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader
              title="Transaction Details"
              subtitle={`Recorded ${new Date(txn.TransactionTimestamp).toLocaleString()}`}
              action={
                txn.SenderCustomerID ? (
                  <Link
                    to={`/customers/${txn.SenderCustomerID}`}
                    className="btn-secondary text-xs"
                  >
                    View Customer #{txn.SenderCustomerID}
                  </Link>
                ) : null
              }
            />
            <CardBody>
              <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Transaction ID</dt>
                  <dd className="font-mono text-sentinel-textPrimary font-semibold">#{txn.TransactionID}</dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Timestamp</dt>
                  <dd className="font-mono text-sentinel-textPrimary">
                    {new Date(txn.TransactionTimestamp).toLocaleString()}
                  </dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Amount</dt>
                  <dd className="font-mono text-sentinel-textPrimary font-semibold">
                    ₹{Number(txn.Amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Transaction Status</dt>
                  <dd><Badge value={txn.Status} /></dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Transaction Type</dt>
                  <dd className="font-mono text-sentinel-textPrimary">
                    {txn.TransactionTypeName ?? `Type #${txn.TransactionTypeID}`}
                  </dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Sender Account</dt>
                  <dd className="font-mono text-sentinel-textPrimary">
                    {txn.SenderAccountNumber}
                    {txn.SenderAccountType ? ` (${txn.SenderAccountType})` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Receiver Account / UPI ID</dt>
                  <dd className="font-mono text-sentinel-textPrimary">
                    {txn.ReceiverAccountNumber ?? txn.ReceiverUPIID ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Merchant</dt>
                  <dd className="text-sentinel-textPrimary">
                    {txn.MerchantName
                      ? `${txn.MerchantName}${txn.MerchantCategory ? ` (${txn.MerchantCategory})` : ''}`
                      : txn.MerchantID
                        ? `Merchant #${txn.MerchantID}`
                        : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Card Reference Token</dt>
                  <dd className="font-mono text-sentinel-textPrimary">{txn.CardReferenceToken ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Device ID</dt>
                  <dd className="font-mono text-sentinel-textPrimary">{txn.DeviceID ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">IP Address</dt>
                  <dd className="font-mono text-sentinel-textPrimary">{txn.IPAddress ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Location</dt>
                  <dd className="text-sentinel-textPrimary">{txn.Location ?? '—'}</dd>
                </div>
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="ML Fraud Assessment"
              subtitle="Model scoring output stored in MySQL"
              action={
                <div className="flex flex-wrap items-center gap-2">
                  {models.length > 0 && (
                    <select
                      aria-label="Select scoring model"
                      value={selectedModel}
                      onChange={e => setSelectedModel(e.target.value)}
                      disabled={scoring}
                      className="select h-8 text-xs w-56"
                    >
                      {models.map(m => (
                        <option key={m.model_key} value={m.model_key}>
                          {m.display_name}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={handleScoreTransaction}
                    disabled={scoring || models.length === 0}
                    className="btn-primary h-8 text-xs"
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    {scoring
                      ? 'Scoring…'
                      : txn.RiskStatus === 'NOT_SCORED'
                        ? 'Score Transaction'
                        : 'Re-score Transaction'}
                  </button>
                </div>
              }
            />
            <CardBody className="space-y-4">
              {scoreNotice && (
                <div
                  role="status"
                  className="flex items-center gap-2 p-2.5 rounded-lg bg-risk-clearBg border border-risk-clearBorder text-xs text-risk-clear"
                >
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                  <span>{scoreNotice}</span>
                </div>
              )}
              <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Fraud Probability</dt>
                  <dd className="font-mono text-sm font-semibold text-sentinel-textPrimary">
                    {txn.FraudScore !== null ? `${(Number(txn.FraudScore) * 100).toFixed(2)}% (${Number(txn.FraudScore).toFixed(4)})` : 'Not scored'}
                  </dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Fraud Prediction</dt>
                  <dd>
                    {txn.FraudPrediction
                      ? <Badge value={txn.FraudPrediction} />
                      : <span className="text-sentinel-textMuted">Not scored</span>}
                  </dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Risk Status</dt>
                  <dd><Badge value={txn.RiskStatus} /></dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Model Version</dt>
                  <dd className="font-mono text-sentinel-textPrimary">{txn.ModelVersion ?? '—'}</dd>
                </div>
              </dl>
            </CardBody>
          </Card>

          {hybrid && (
            <Card>
              <CardHeader
                title="Explainable Hybrid Risk Dossier"
                subtitle={`ML + Behavioural + Graph Assessment · ${hybrid.final_hybrid_assessment.scoring_mode}`}
                action={
                  <Link to="/network" className="btn-secondary h-7 text-xs">
                    <Network className="w-3.5 h-3.5" />
                    Network Intel
                  </Link>
                }
              />
              <CardBody className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded bg-sentinel-well border border-sentinel-borderDefault">
                    <p className="text-sentinel-textSecondary">ML Probability</p>
                    <p className="font-mono font-semibold text-sentinel-textPrimary mt-0.5">
                      {hybrid.ml_assessment.fraud_probability !== null
                        ? hybrid.ml_assessment.fraud_probability.toFixed(4)
                        : 'Unscored'}
                    </p>
                  </div>
                  <div className="p-3 rounded bg-sentinel-well border border-sentinel-borderDefault">
                    <p className="text-sentinel-textSecondary">Behavioural Score</p>
                    <p className="font-mono font-semibold text-sentinel-textPrimary mt-0.5">
                      {hybrid.behavioural_indicators.behavioural_risk_score.toFixed(2)}
                    </p>
                  </div>
                  <div className="p-3 rounded bg-sentinel-well border border-sentinel-borderDefault">
                    <p className="text-sentinel-textSecondary">Graph Score</p>
                    <p className="font-mono font-semibold text-sentinel-textPrimary mt-0.5">
                      {(hybrid.graph_indicators?.graph_risk_score ?? 0).toFixed(2)}
                    </p>
                  </div>
                  <div className="p-3 rounded bg-sentinel-well border border-sentinel-borderDefault">
                    <p className="text-sentinel-textSecondary">Hybrid Risk</p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="font-mono font-semibold text-sentinel-textPrimary">
                        {hybrid.final_hybrid_assessment.hybrid_risk_score.toFixed(4)}
                      </span>
                      <Badge value={hybrid.final_hybrid_assessment.hybrid_risk_level} />
                    </div>
                  </div>
                </div>
                <ul className="space-y-1.5 text-xs text-sentinel-textSecondary">
                  {hybrid.final_hybrid_assessment.explanations.map((exp, idx) => (
                    <li key={idx} className="p-2 rounded bg-sentinel-well border border-sentinel-borderDefault">
                      {exp}
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}

          <TransactionExplainability
            transactionId={txn.TransactionID}
            refreshKey={`${txn.RiskStatus}:${txn.FraudScore ?? 'none'}:${txn.ModelVersion ?? 'none'}`}
          />

          <Card>
            <CardHeader
              title="Prior Sender History"
              subtitle={`${history.length} earlier transaction${history.length === 1 ? '' : 's'} by sender customer`}
            />
            <CardBody className="p-0">
              {history.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    icon={<ArrowLeftRight className="w-6 h-6" />}
                    title="No prior sender history"
                    message="No earlier transactions were found for this sender customer."
                  />
                </div>
              ) : (
                <div className="table-container">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Timestamp</th>
                        <th>Type</th>
                        <th className="text-right">Amount</th>
                        <th>Location</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.slice(-20).reverse().map(item => (
                        <tr key={item.TransactionID}>
                          <td className="font-mono">
                            <Link
                              to={`/transactions/${item.TransactionID}`}
                              className="text-sentinel-primary hover:text-sentinel-primaryHover font-medium underline-offset-2 hover:underline"
                            >
                              #{item.TransactionID}
                            </Link>
                          </td>
                          <td className="font-mono text-xs text-sentinel-textSecondary whitespace-nowrap">
                            {new Date(item.TransactionTimestamp).toLocaleString()}
                          </td>
                          <td className="text-xs text-sentinel-textSecondary">{item.TransactionTypeName}</td>
                          <td className="text-right font-mono text-sentinel-textPrimary font-medium tabular-nums">
                            ₹{Number(item.Amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="text-xs text-sentinel-textSecondary">{item.Location ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>
        </>
      )}
    </div>
  )
}
