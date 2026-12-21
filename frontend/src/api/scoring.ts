import { apiClient } from './client'

export interface ScoringModelInfo {
  model_key:        string
  display_name:     string
  model_name:       string
  experiment_label: string
  model_version:    string
  is_default:       boolean
  threshold:        number
  feature_count:    number
}

export interface ScoringRunPayload {
  model_key?:          string
  limit?:              number
  transaction_ids?:    number[]
  rescore?:            boolean
  auto_create_alerts?: boolean
}

export interface ScoredTransactionResult {
  transaction_id:   number
  fraud_score:      number
  fraud_prediction: 'LEGITIMATE' | 'FRAUDULENT'
  risk_status:      'LOW' | 'MEDIUM' | 'HIGH'
  model_version:    string
  alert_id:         number | null
}

export interface ScoringRunResponse {
  model_key:        string
  model_version:    string
  threshold:        number
  requested_count:  number
  scored_count:     number
  fraudulent_count: number
  legitimate_count: number
  alerts_created:   number
  skipped:          Array<{ transaction_id: number | null; reason: string }>
  results:          ScoredTransactionResult[]
}

export async function fetchScoringModels() {
  const { data } = await apiClient.get<{
    models: ScoringModelInfo[]
    default_model_key: string
  }>('/v1/scoring/models')
  return data
}

export async function runBatchScoring(payload: ScoringRunPayload = {}) {
  const { data } = await apiClient.post<ScoringRunResponse>(
    '/v1/scoring/run',
    payload,
    { timeout: 60_000 },
  )
  return data
}

export async function scoreSingleTransaction(
  transactionId: number | string,
  payload: Omit<ScoringRunPayload, 'limit' | 'transaction_ids'> = {},
) {
  const { data } = await apiClient.post<ScoringRunResponse>(
    `/v1/transactions/${transactionId}/score`,
    payload,
    { timeout: 30_000 },
  )
  return data
}
