/**
 * ApiStatusBanner
 * Top-of-page banner showing live health from GET /api/v1/health.
 * Displays: API status, DB connection, MySQL version, last-checked time.
 * Includes a manual retry button.
 */
import { CheckCircle, XCircle, RefreshCw, Loader2 } from 'lucide-react'
import type { HealthResponse } from '../../types/api'

interface Props {
  health:    HealthResponse | undefined
  isLoading: boolean
  isError:   boolean
  error:     Error | null
  refetch:   () => void
  isFetching: boolean
}

function Pill({
  ok, label,
}: { ok: boolean; label: string }) {
  return (
    <span className={`
      inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border
      ${ok
        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
        : 'bg-red-500/10    text-red-400    border-red-500/20'}
    `}>
      {ok ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
      {label}
    </span>
  )
}

export default function ApiStatusBanner({
  health, isLoading, isError, error, refetch, isFetching,
}: Props) {
  const checkedAt = health?.timestamp
    ? new Date(health.timestamp).toLocaleTimeString('en-IN', {
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      })
    : null

  return (
    <div className="card px-5 py-3 flex items-center justify-between flex-wrap gap-3">
      {/* Left: status pills */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider mr-1">
          System
        </span>

        {isLoading && (
          <span className="flex items-center gap-1.5 text-xs text-slate-500">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Checking health…
          </span>
        )}

        {isError && !isLoading && (
          <>
            <Pill ok={false} label="API Unreachable" />
            <span className="text-xs text-red-400/70 max-w-xs truncate">
              {error?.message ?? 'Connection failed'}
            </span>
          </>
        )}

        {health && (
          <>
            <Pill
              ok={health.status === 'healthy'}
              label={health.status === 'healthy' ? 'API Online' : 'API Degraded'}
            />
            <Pill
              ok={health.database_connected}
              label={health.database_connected ? 'MySQL Connected' : 'MySQL Offline'}
            />
            {health.database_connected && (
              <span className="text-xs text-slate-600">
                MySQL {health.mysql_version}
              </span>
            )}
          </>
        )}
      </div>

      {/* Right: timestamp + retry */}
      <div className="flex items-center gap-3">
        {checkedAt && (
          <span className="text-xs text-slate-600">
            Last checked {checkedAt}
          </span>
        )}
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="btn-secondary text-xs py-1.5 px-2.5"
          aria-label="Retry health check"
        >
          <RefreshCw className={`w-3 h-3 ${isFetching ? 'animate-spin' : ''}`} />
          {isFetching ? 'Checking…' : 'Retry'}
        </button>
      </div>
    </div>
  )
}
