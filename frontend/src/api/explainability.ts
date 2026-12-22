import { apiClient } from './client'

export interface ShapFeatureContribution {
  feature: string
  raw_value: string | number | boolean | null
  shap_value: number
  abs_shap: number
}

export interface MlExplanation {
  model_key: string
  model_version: string
  threshold: number
  base_value: number
  recalculated_score: number
  additivity_error: number
  top_features: ShapFeatureContribution[]
  other_features_sum: number
  other_features_count: number
  all_features: ShapFeatureContribution[]
}

export interface LedgerRuleItem {
  rule_id: string
  label: string
  weight: number
  effective_weight: number
  weighted_contribution: number
  overlaps_model_input?: boolean
}

export interface ScoreLedger {
  weights: { ml: number; behavioural: number; graph: number }
  ml_base_contribution: number
  ml_feature_contributions: Array<{
    feature: string
    raw_value: string | number | boolean | null
    shap_value: number
    weighted_contribution: number
  }>
  ml_total_contribution: number
  behavioural_component: {
    label: string
    raw_score: number
    score: number
    clamped: boolean
    total_contribution: number
    rules: LedgerRuleItem[]
  }
  graph_component: {
    raw_score: number
    score: number
    clamped: boolean
    total_contribution: number
    rules: LedgerRuleItem[]
  }
  ledger_total: number
  hybrid_risk_score: number
  hybrid_risk_level: string | null
  ledger_matches_hybrid: boolean
}

export interface TransactionExplainabilityResponse {
  transaction_id: number
  status: 'ok' | 'score_mismatch' | 'unscored' | 'unsupported'
  supported: boolean
  scored: boolean
  model_key: string | null
  model_version: string | null
  stored_score: number | null
  recalculated_score: number | null
  score_diff: number | null
  matches_stored: boolean | null
  prediction: string | null
  risk_status: string | null
  message: string | null
  warning: string | null
  ml_explanation: MlExplanation | null
  score_ledger: ScoreLedger | null
}

export interface GlobalShapResponse {
  model_key: string
  model_version: string
  split: string
  seed: number
  sample_size: number
  date_range: { start: string; end: string }
  max_additivity_error: number
  generated_at_utc: string
  features: Array<{ feature: string; mean_abs_shap: number }>
}

export async function fetchTransactionExplanation(
  transactionId: number | string,
): Promise<TransactionExplainabilityResponse> {
  const { data } = await apiClient.get<TransactionExplainabilityResponse>(
    `/v1/explainability/transactions/${transactionId}`,
  )
  return data
}

export async function fetchGlobalExplainability(): Promise<GlobalShapResponse> {
  const { data } = await apiClient.get<GlobalShapResponse>('/v1/explainability/global')
  return data
}
