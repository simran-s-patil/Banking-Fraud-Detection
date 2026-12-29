import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Bell, LogOut, Menu, Search, UserCheck } from 'lucide-react'
import { useHealth } from '../../hooks/useHealth'
import { useMetrics } from '../../hooks/useMetrics'
import { useAuth } from '../../context/AuthContext'

const routeTitles: Record<string, string> = {
  '/':               'Overview Dashboard',
  '/transactions':   'Transaction Monitoring',
  '/customers':      'Customer Management',
  '/alerts':         'Fraud Alert Centre',
  '/investigations': 'Forensic Investigations',
  '/network':        'Network Intelligence',
  '/response':       'Fraud Response',
}

function getTitle(pathname: string) {
  if (pathname === '/') return 'Overview Dashboard'
  for (const [route, title] of Object.entries(routeTitles)) {
    if (route !== '/' && pathname.startsWith(route)) return title
  }
  return 'Fraud Intelligence'
}

interface TopbarProps {
  onOpenMobileNav?: () => void
}

export default function Topbar({ onOpenMobileNav }: TopbarProps) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const title = getTitle(pathname)
  const { data: health, isLoading, isError } = useHealth()
  const { data: metrics } = useMetrics()
  const { user, logout } = useAuth()
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const [globalQuery, setGlobalQuery] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)

  const openAlerts = metrics?.open_alerts ?? 0

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  function handleGlobalSearch(e: React.FormEvent) {
    e.preventDefault()
    const q = globalQuery.trim()
    if (!q) return
    if (/^\d{10,}$/.test(q)) {
      navigate(`/transactions?account_number=${encodeURIComponent(q)}`)
    } else if (/^\d+$/.test(q)) {
      navigate(`/transactions/${encodeURIComponent(q)}`)
    } else {
      navigate(`/customers?search=${encodeURIComponent(q)}`)
    }
    setGlobalQuery('')
    searchInputRef.current?.blur()
  }

  async function handleLogout() {
    setLoggingOut(true)
    setLogoutError(null)
    try {
      await logout()
      navigate('/login', { replace: true })
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Logout failed. Please try again.'
      setLogoutError(msg)
    } finally {
      setLoggingOut(false)
    }
  }

  const dotColor = isLoading
    ? 'bg-slate-400 animate-pulse-slow'
    : isError
      ? 'bg-risk-critical'
      : health?.status === 'healthy' && health.database_connected
        ? 'bg-risk-clear'
        : 'bg-risk-warning'

  const statusPillStyle = isLoading
    ? 'bg-sentinel-well border-sentinel-borderDefault text-sentinel-textSecondary'
    : isError
      ? 'bg-risk-criticalBg border-risk-criticalBorder text-risk-critical'
      : health?.status === 'healthy' && health.database_connected
        ? 'bg-risk-clearBg border-risk-clearBorder text-risk-clear'
        : 'bg-risk-warningBg border-risk-warningBorder text-risk-warning'

  const statusLabel = isLoading
    ? 'Checking…'
    : isError
      ? 'API Offline'
      : health?.status === 'healthy' && health.database_connected
        ? 'System Healthy'
        : 'Degraded'

  return (
    <header className="
      h-16 flex items-center justify-between gap-4
      px-4 md:px-6 border-b border-[#E2E8F0]
      bg-white flex-shrink-0
    ">
      {/* Left: Mobile Menu + Breadcrumbs */}
      <div className="flex items-center gap-3 min-w-0">
        {onOpenMobileNav && (
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Open navigation menu"
            className="lg:hidden p-2 -ml-1 rounded text-sentinel-textSecondary hover:text-sentinel-textPrimary hover:bg-sentinel-well"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <div className="min-w-0">
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sentinel-textSecondary">
            <span className="text-sentinel-primary">SENTINEL</span>
            <span>/</span>
            <span>FRAUD MONITORING</span>
            <span>/</span>
            <span className="text-sentinel-textPrimary truncate">{title.toUpperCase()}</span>
          </div>
          <h1 className="text-sm sm:hidden font-semibold text-sentinel-textPrimary truncate">{title}</h1>
        </div>
      </div>

      {/* Center: Global Search [⌘K] */}
      <form onSubmit={handleGlobalSearch} className="hidden md:flex items-center flex-1 max-w-md mx-2">
        <div className="relative w-full">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-sentinel-textMuted pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={globalQuery}
            onChange={e => setGlobalQuery(e.target.value)}
            placeholder="Search transaction ID, account #, or customer…"
            aria-label="Global search"
            className="w-full h-8 pl-9 pr-12 bg-white border border-sentinel-borderStrong rounded text-[13px] text-sentinel-textPrimary placeholder:text-sentinel-textMuted focus:outline-none focus:border-sentinel-primary focus:ring-2 focus:ring-sentinel-primary/15 transition-all"
          />
          <button
            type="button"
            onClick={() => searchInputRef.current?.focus()}
            className="absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[10px] bg-sentinel-well text-sentinel-textSecondary px-1.5 py-0.5 rounded border border-sentinel-borderDefault hover:bg-slate-100"
            title="Press ⌘K to focus search"
          >
            ⌘K
          </button>
        </div>
      </form>

      {/* Right: Health, Alerts Bell, User & Logout */}
      <div className="flex items-center gap-2.5 flex-shrink-0">
        <div className={`flex items-center gap-2 px-2.5 py-1 rounded-full border text-xs font-medium ${statusPillStyle}`}>
          <span
            className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${dotColor}`}
            aria-hidden="true"
          />
          <span className="hidden sm:inline">{statusLabel}</span>
        </div>

        <Link
          to="/alerts"
          aria-label="Open Fraud Alerts"
          title={openAlerts > 0 ? `${openAlerts} open fraud alerts` : 'Fraud Alerts'}
          className="relative p-1.5 text-sentinel-textSecondary hover:text-sentinel-textPrimary hover:bg-sentinel-well rounded transition-colors"
        >
          <Bell className="w-[18px] h-[18px]" />
          {openAlerts > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 bg-risk-critical text-white font-mono text-[9px] font-bold rounded-full flex items-center justify-center leading-none">
              {openAlerts > 99 ? '99+' : openAlerts}
            </span>
          )}
        </Link>

        <div className="hidden sm:block h-5 w-[1px] bg-[#E2E8F0]" />

        {user && (
          <div className="flex items-center gap-2">
            {logoutError && (
              <span role="alert" className="text-xs text-risk-critical">
                {logoutError}
              </span>
            )}
            <div className="hidden lg:flex items-center gap-2 px-2.5 py-1 rounded bg-sentinel-well border border-sentinel-borderDefault">
              <UserCheck className="w-3.5 h-3.5 text-sentinel-primary" />
              <span className="text-xs font-semibold text-sentinel-textPrimary">{user.username}</span>
              <span className="text-[11px] text-sentinel-textSecondary">· {user.role}</span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              aria-label="Sign out"
              className="
                flex items-center gap-1.5 px-2.5 h-8 rounded
                bg-white hover:bg-risk-criticalBg border border-sentinel-borderStrong hover:border-risk-criticalBorder
                text-xs font-medium text-sentinel-textPrimary hover:text-risk-critical
                transition-colors disabled:opacity-50
              "
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{loggingOut ? 'Signing out…' : 'Logout'}</span>
            </button>
          </div>
        )}
      </div>
    </header>
  )
}
