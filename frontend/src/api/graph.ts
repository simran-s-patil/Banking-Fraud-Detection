import { apiClient } from './client'

export interface GraphOverview {
  node_count:                    number
  edge_count:                    number
  transaction_count:             number
  account_nodes:                 number
  external_upi_nodes:            number
  merchant_nodes:                number
  weakly_connected_components:   number
  strongly_connected_components: number
  community_count:               number
  cycle_count:                   number
  cycles_sample:                 number[][]
  suspicious_account_count:      number
  top_pagerank_accounts: Array<{
    account_number: number
    pagerank:       number
    in_degree:      number
    out_degree:     number
  }>
}

export interface AccountGraphProfile {
  account_number:    number
  node_id:           string
  in_degree:         number
  out_degree:        number
  weighted_in:       number
  weighted_out:      number
  degree_centrality: number
  pagerank:          number
  community_id:      number | null
  in_cycle:          boolean
  graph_risk_score:  number
  pattern_types:     string[]
  reasons:           string[]
  repeated_counterparties: Array<{
    direction:          'INCOMING' | 'OUTGOING'
    counterparty_id:    string
    counterparty_label: string
    counterparty_type:  string
    tx_count:           number
    total_amount:       number
  }>
}

export interface GraphNode {
  id:               string
  node_type:        'ACCOUNT' | 'EXTERNAL_UPI' | 'MERCHANT'
  label:            string
  account_number:   number | null
  flagged_tx_count: number
  in_degree:        number
  out_degree:       number
  is_center:        boolean
}

export interface GraphEdge {
  source:          string
  target:          string
  edge_type:       'P2P_TRANSFER' | 'EXTERNAL_UPI' | 'MERCHANT_PAYMENT'
  tx_count:        number
  total_amount:    number
  flagged_count:   number
  transaction_ids: number[]
  last_ts:         string
}

export interface AccountNeighborsResponse {
  center_node: string
  nodes:       GraphNode[]
  edges:       GraphEdge[]
  truncated:   boolean
}

export interface GraphCluster {
  community_id:       number
  node_count:         number
  account_count:      number
  edge_count:         number
  total_transactions: number
  total_amount:       number
  flagged_node_count: number
  sample_accounts:    number[]
}

export interface SuspiciousPatternItem {
  account_number:   number
  node_id:          string
  pattern_types:    string[]
  primary_pattern:  string
  graph_risk_score: number
  in_degree:        number
  out_degree:       number
  weighted_in:      number
  weighted_out:     number
  pagerank:         number
  community_id:     number | null
  flagged_tx_count: number
  reasons:          string[]
}

export interface HybridTransactionAssessment {
  transaction_id: number
  ml_assessment: {
    scored:            boolean
    fraud_probability: number | null
    prediction:        string | null
    risk_status:       string | null
    model_version:     string | null
  }
  behavioural_indicators: {
    behavioural_risk_score: number
    amount_zscore_sender:   number
    sender_txn_count_10m:   number
    sender_txn_count_60m:   number
    sender_fanout_60m:      number
    is_night:               boolean
    is_new_receiver:        boolean
    device_changed:         boolean
    location_changed:       boolean
    reasons:                string[]
  }
  graph_indicators: {
    transaction_id:        number
    as_of_timestamp:       string
    transaction_type:      string
    sender_account_number: number
    target_node:           string | null
    prior_graph_nodes:     number
    prior_graph_edges:     number
    sender_out_degree:     number
    sender_in_degree:      number
    sender_weighted_out:   number
    sender_weighted_in:    number
    receiver_in_degree:    number
    prior_pair_tx_count:   number
    is_reciprocal_edge:    boolean
    graph_risk_score:      number
    reasons:               string[]
  }
  final_hybrid_assessment: {
    scoring_mode:      string
    weights?: {
      ml_weight:          number
      behavioural_weight: number
      graph_weight:       number
    }
    hybrid_risk_score: number
    hybrid_risk_level: 'LOW' | 'MEDIUM' | 'HIGH'
    explanations:      string[]
  }
}

export async function fetchGraphOverview(params: { window_days?: number; include_merchants?: boolean } = {}) {
  const { data } = await apiClient.get<GraphOverview>('/v1/graph/overview', { params })
  return data
}

export async function fetchAccountGraphProfile(accountNumber: number | string, params: { window_days?: number } = {}) {
  const { data } = await apiClient.get<AccountGraphProfile>(`/v1/graph/accounts/${accountNumber}`, { params })
  return data
}

export async function fetchAccountNeighbors(
  accountNumber: number | string,
  params: { depth?: number; window_days?: number; include_merchants?: boolean; limit?: number } = {},
) {
  const { data } = await apiClient.get<AccountNeighborsResponse>(
    `/v1/graph/accounts/${accountNumber}/neighbors`,
    { params },
  )
  return data
}

export async function fetchGraphClusters(
  params: { window_days?: number; include_merchants?: boolean; limit?: number; offset?: number } = {},
) {
  const { data } = await apiClient.get<{ clusters: GraphCluster[]; count: number; total: number }>(
    '/v1/graph/clusters',
    { params },
  )
  return data
}

export async function fetchSuspiciousPatterns(
  params: {
    window_days?: number
    include_merchants?: boolean
    pattern_type?: string
    limit?: number
    offset?: number
  } = {},
) {
  const { data } = await apiClient.get<{ patterns: SuspiciousPatternItem[]; count: number; total: number }>(
    '/v1/graph/suspicious-patterns',
    { params },
  )
  return data
}

export async function fetchHybridTransactionAssessment(transactionId: number | string) {
  const { data } = await apiClient.get<HybridTransactionAssessment>(
    `/v1/hybrid/transactions/${transactionId}`,
  )
  return data
}
