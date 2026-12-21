import { apiClient } from './client'
import type { CustomerAccount, CustomerDetailResponse } from '../types/api'

export interface CustomerSearchParams {
  customer_id?: number
  account_number?: number
  account_type?: string
  min_balance?: number
  max_balance?: number
  search?: string
  limit?: number
  offset?: number
}

export interface CustomerListResponse {
  customers: CustomerAccount[]
  count: number
  total: number
  limit: number
  offset: number
}

export async function fetchCustomers(params: CustomerSearchParams = {}) {
  const { data } = await apiClient.get<CustomerListResponse>(
    '/v1/customers',
    { params },
  )
  return data
}

export async function fetchCustomerDetail(
  customerId: number | string,
  params: { transaction_limit?: number; transaction_offset?: number } = {},
) {
  const { data } = await apiClient.get<CustomerDetailResponse>(
    `/v1/customers/${customerId}`,
    { params },
  )
  return data
}
