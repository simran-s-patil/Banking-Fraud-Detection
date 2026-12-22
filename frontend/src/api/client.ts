/**
 * Axios instance for the Banking Fraud Detection API.
 *
 * All requests are routed through the Vite /api proxy (vite.config.ts),
 * which forwards to http://localhost:8000 in development.
 * HttpOnly session cookies are sent automatically via withCredentials: true.
 * CSRF tokens are kept strictly in-memory (never localStorage/sessionStorage).
 */
import axios from 'axios'

let csrfTokenInMemory: string | null = null
let onUnauthorizedCallback: (() => void) | null = null

export function setCsrfToken(token: string | null) {
  csrfTokenInMemory = token
}

export function getCsrfToken(): string | null {
  return csrfTokenInMemory
}

export function setOnUnauthorized(cb: (() => void) | null) {
  onUnauthorizedCallback = cb
}

export const apiClient = axios.create({
  baseURL: '/api',
  timeout: 10_000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
})

// Attach X-CSRF-Token from memory on state-changing requests
apiClient.interceptors.request.use((config) => {
  const method = (config.method ?? 'get').toUpperCase()
  if (
    csrfTokenInMemory &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)
  ) {
    config.headers.set('X-CSRF-Token', csrfTokenInMemory)
  }
  return config
})

// Normalise errors and handle 401 session expiry on protected endpoints
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status
      const url = error.config?.url ?? ''
      const detail = (error.response?.data as { detail?: string })?.detail

      if (
        status === 401 &&
        !url.includes('/v1/auth/login') &&
        !url.includes('/v1/auth/me')
      ) {
        onUnauthorizedCallback?.()
      }

      const isNetworkError = !error.response
      const message = isNetworkError
        ? 'Unable to reach the server. Please check that the backend is running.'
        : (detail ?? error.message ?? 'Unknown API error')

      return Promise.reject(
        Object.assign(new Error(message), {
          status,
          isApiError: true,
          isNetworkError,
        }),
      )
    }
    return Promise.reject(error)
  },
)
