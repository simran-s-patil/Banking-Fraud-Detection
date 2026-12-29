/**
 * Authentication API helpers.
 * Uses HttpOnly cookie sessions managed by FastAPI + X-CSRF-Token in memory.
 */
import { apiClient } from './client'

export interface AuthUser {
  user_id: number
  username: string
  role: 'FRAUD_ANALYST' | 'BANK_MANAGER' | 'CUSTOMER'
}

export interface LoginResponse {
  user: AuthUser
  csrf_token: string
  expires_at: string
}

export interface AuthMeResponse extends AuthUser {
  csrf_token: string
}

export async function loginApi(
  identifier: string,
  password: string,
): Promise<LoginResponse> {
  const { data } = await apiClient.post<LoginResponse>('/v1/auth/login', {
    identifier,
    password,
  })
  return data
}

export async function fetchCurrentUser(): Promise<AuthMeResponse> {
  const { data } = await apiClient.get<AuthMeResponse>('/v1/auth/me')
  return data
}

export async function logoutApi(): Promise<void> {
  await apiClient.post('/v1/auth/logout')
}
