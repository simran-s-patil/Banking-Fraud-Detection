import { apiClient } from './client'
import type { MetricsResponse } from '../types/api'

export interface OverviewAnalytics {
  risk_distribution: {
    NOT_SCORED: number
    LOW:        number
    MEDIUM:     number
    HIGH:       number
  }
  channel_breakdown: Array<{
    transaction_type: string
    total_count:      number
    fraudulent_count: number
    high_risk_count:  number
    total_amount:     number
  }>
  alert_breakdown: {
    OPEN:            number
    UNDER_REVIEW:    number
    CONFIRMED_FRAUD: number
    FALSE_POSITIVE:  number
    CLOSED:          number
    total:           number
  }
  investigation_breakdown: {
    OPEN:        number
    IN_PROGRESS: number
    RESOLVED:    number
    total:       number
  }
  transaction_trends: Array<{
    period:           string
    total_count:      number
    fraudulent_count: number
    legitimate_count: number
    unscored_count:   number
    total_amount:     number
  }>
}

export async function fetchMetrics(): Promise<MetricsResponse> {
  const { data } = await apiClient.get<MetricsResponse>('/v1/overview/metrics')
  return data
}

export async function fetchOverviewAnalytics(): Promise<OverviewAnalytics> {
  const { data } = await apiClient.get<OverviewAnalytics>('/v1/overview/analytics')
  return data
}
