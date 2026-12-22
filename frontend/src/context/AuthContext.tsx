import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  fetchCurrentUser,
  loginApi,
  logoutApi,
  type AuthUser,
} from '../api/auth'
import { setCsrfToken, setOnUnauthorized } from '../api/client'

interface AuthContextValue {
  user: AuthUser | null
  isLoading: boolean
  sessionNotice: string | null
  login: (identifier: string, password: string) => Promise<void>
  logout: () => Promise<void>
  clearSessionNotice: () => void
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [sessionNotice, setSessionNotice] = useState<string | null>(null)
  const queryClient = useQueryClient()

  // Verify existing HttpOnly cookie session on initial load / page refresh
  useEffect(() => {
    let active = true
    fetchCurrentUser()
      .then((me) => {
        if (active) {
          setCsrfToken(me.csrf_token)
          setUser({
            user_id: me.user_id,
            username: me.username,
            role: me.role,
          })
        }
      })
      .catch(() => {
        if (active) {
          setCsrfToken(null)
          setUser(null)
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  // Handle mid-session 401 expiry/revocation from protected API endpoints
  useEffect(() => {
    setOnUnauthorized(() => {
      setCsrfToken(null)
      setUser(null)
      queryClient.clear()
      setSessionNotice('Your session has expired or was revoked. Please sign in again.')
    })
    return () => setOnUnauthorized(null)
  }, [queryClient])

  const login = useCallback(async (identifier: string, password: string) => {
    const res = await loginApi(identifier, password)
    setCsrfToken(res.csrf_token)
    setUser(res.user)
    setSessionNotice(null)
  }, [])

  const logout = useCallback(async () => {
    await logoutApi()
    setCsrfToken(null)
    setUser(null)
    queryClient.clear()
  }, [queryClient])

  const clearSessionNotice = useCallback(() => setSessionNotice(null), [])

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        sessionNotice,
        login,
        logout,
        clearSessionNotice,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
