import { apiClient } from './client'
import type {
  Investigation,
  InvestigationOutcome,
  ResolutionStatus,
} from '../types/api'

export interface InvestigationSearchParams {
  resolution_status?: string
  outcome?: string
  limit?: number
}

export interface CreateInvestigationPayload {
  alert_id: number
  investigator_name: string
  notes?: string
}

export interface UpdateInvestigationPayload {
  notes?: string
  outcome?: InvestigationOutcome
  resolution_status?: ResolutionStatus
}

export async function fetchInvestigations(params: InvestigationSearchParams = {}) {
  const { data } = await apiClient.get<{
    investigations: Investigation[]
    count: number
  }>('/v1/investigations', { params })
  return data
}

export async function fetchInvestigationDetail(id: number | string) {
  const { data } = await apiClient.get<{ investigation: Investigation }>(
    `/v1/investigations/${id}`,
  )
  return data
}

export async function createInvestigation(payload: CreateInvestigationPayload) {
  const { data } = await apiClient.post<{ investigation: Investigation }>(
    '/v1/investigations',
    payload,
  )
  return data
}

export async function updateInvestigation(
  id: number | string,
  payload: UpdateInvestigationPayload,
) {
  const { data } = await apiClient.patch<{ investigation: Investigation }>(
    `/v1/investigations/${id}`,
    payload,
  )
  return data
}
