import { apiClient } from './client'
import type { AlertReviewStatus, FraudAlert } from '../types/api'

export interface AlertSearchParams {
  review_status?: string
  risk_status?: string
  limit?: number
  offset?: number
}

export interface AlertListResponse {
  alerts: FraudAlert[]
  count: number
  total: number
  limit: number
  offset: number
}

export async function fetchAlerts(params: AlertSearchParams = {}) {
  const { data } = await apiClient.get<AlertListResponse>(
    '/v1/alerts',
    { params },
  )
  return data
}

export async function fetchAlertDetail(id: number | string) {
  const { data } = await apiClient.get<{ alert: FraudAlert }>(`/v1/alerts/${id}`)
  return data
}

export async function updateAlertStatus(id: number | string, newStatus: AlertReviewStatus) {
  const { data } = await apiClient.patch<{
    alert_id: number
    previous_status: AlertReviewStatus
    new_status: AlertReviewStatus
  }>(`/v1/alerts/${id}/status`, { new_status: newStatus })
  return data
}

export async function generateAlerts(limit = 200) {
  const { data } = await apiClient.post<{
    candidate_count: number
    alerts_created: number
    alert_ids: number[]
  }>('/v1/alerts/generate', { limit })
  return data
}
