import { apiClient } from './client'
import type { Transaction, TransactionHistoryItem } from '../types/api'

export interface TransactionSearchParams {
  transaction_id?: number
  account_number?: number
  date_from?: string
  date_to?: string
  min_amount?: number
  max_amount?: number
  risk_status?: string
  fraud_prediction?: string
  transaction_type?: string
  limit?: number
  offset?: number
}

export interface TransactionListResponse {
  transactions: Transaction[]
  count: number
  total: number
  limit: number
  offset: number
}

export async function fetchTransactions(params: TransactionSearchParams = {}) {
  const { data } = await apiClient.get<TransactionListResponse>(
    '/v1/transactions',
    { params },
  )
  return data
}

export async function fetchTransactionDetail(id: number | string) {
  const { data } = await apiClient.get<{
    transaction: Transaction
    history: TransactionHistoryItem[]
  }>(`/v1/transactions/${id}`)
  return data
}
