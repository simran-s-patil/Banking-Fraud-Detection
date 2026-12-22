/**
 * Login Page — Connected to FastAPI POST /api/v1/auth/login
 *
 * Uses HttpOnly cookie sessions managed by the backend.
 * Never stores passwords, session IDs, or tokens in localStorage/sessionStorage.
 */
import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import {
  ShieldCheck,
  Eye,
  EyeOff,
  LogIn,
  RotateCcw,
  AlertCircle,
  Loader2,
  User,
  Lock,
  Activity,
  Network,
  Cpu,
} from 'lucide-react'
import { useFormValidation } from '../hooks/useFormValidation'
import { usernameOrEmail, requiredPassword } from '../lib/validators'
import { FormField } from '../components/forms/FormField'
import { useAuth } from '../context/AuthContext'
import { Spinner } from '../components/ui/Spinner'

type LoginForm = {
  identifier: string
  password: string
}

const INITIAL: LoginForm = {
  identifier: '',
  password: '',
}

export default function Login() {
  const { user, isLoading, sessionNotice, login, clearSessionNotice } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const fromPath =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/'

  const {
    values,
    errors,
    touched,
    handleChange,
    handleBlur,
    handleReset,
    validate,
  } = useFormValidation<LoginForm>(INITIAL, {
    identifier: usernameOrEmail(),
    password: requiredPassword(6),
  })

  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)

  if (isLoading) {
    return (
      <div className="min-h-screen bg-sentinel-navRoot flex flex-col items-center justify-center gap-3 text-[#b0c9e8]">
        <Spinner size="lg" />
        <p className="text-xs font-medium">Checking session…</p>
      </div>
    )
  }

  if (user) {
    return <Navigate to={fromPath === '/login' ? '/' : fromPath} replace />
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setAuthError(null)
    clearSessionNotice()

    if (!validate()) return

    setIsSubmitting(true)
    try {
      await login(values.identifier.trim(), values.password)
      navigate(fromPath === '/login' ? '/' : fromPath, { replace: true })
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Authentication failed. Please try again.'
      setAuthError(message)
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleFormReset() {
    handleReset()
    setShowPassword(false)
    setAuthError(null)
    clearSessionNotice()
  }

  const identifierHasError = Boolean(touched.identifier && errors.identifier)
  const passwordHasError = Boolean(touched.password && errors.password)
  const bannerMessage = authError ?? sessionNotice

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Left Branding Panel (~48%) */}
      <div className="hidden md:flex md:w-[48%] bg-gradient-to-br from-[#0B1D30] via-[#102A43] to-[#0B1D30] text-white flex-col justify-between p-10 lg:p-12 border-r border-[#1B3A57] relative overflow-hidden">
        {/* Subtle grid background */}
        <div
          className="absolute inset-0 opacity-[0.06] pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(#96ccff 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />

        {/* Brand Header */}
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-sentinel-primary flex items-center justify-center shadow-sm">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="text-sm font-bold tracking-wider uppercase leading-none">SENTINEL</p>
              <p className="text-[10px] font-semibold tracking-widest text-[#829AB1] uppercase mt-1">
                FRAUD INTELLIGENCE
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1B3A57] border border-[#244b70]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#2E7D32] animate-pulse" />
            <span className="text-[10px] font-semibold text-[#96ccff] tracking-wider uppercase">
              DEFENSE ACTIVE
            </span>
          </div>
        </div>

        {/* Center Constellation Graphic & Value Proposition */}
        <div className="relative z-10 my-auto py-8 max-w-md mx-auto text-center">
          <svg
            viewBox="0 0 240 130"
            className="w-56 h-32 mx-auto mb-6"
            aria-hidden="true"
          >
            <g stroke="#38BDF8" strokeOpacity="0.35" strokeWidth="1.2">
              <line x1="36" y1="90" x2="88" y2="42" />
              <line x1="88" y1="42" x2="120" y2="68" />
              <line x1="120" y1="68" x2="158" y2="34" />
              <line x1="158" y1="34" x2="204" y2="82" />
              <line x1="88" y1="42" x2="158" y2="34" />
              <line x1="36" y1="90" x2="120" y2="68" />
              <line x1="120" y1="68" x2="204" y2="82" />
            </g>
            <circle cx="36" cy="90" r="4" fill="#38BDF8" />
            <circle cx="88" cy="42" r="5" fill="#1769AA" stroke="#96ccff" strokeWidth="1.5" />
            <circle cx="158" cy="34" r="5" fill="#1769AA" stroke="#96ccff" strokeWidth="1.5" />
            <circle cx="204" cy="82" r="4" fill="#38BDF8" />
            <circle cx="120" cy="68" r="16" fill="#1769AA" fillOpacity="0.25" stroke="#38BDF8" strokeWidth="1.5" />
            <circle cx="120" cy="68" r="7" fill="#38BDF8" />
          </svg>

          <h1 className="text-3xl font-semibold text-white tracking-tight">
            Trust every transaction.
          </h1>
          <p className="mt-3 text-sm text-[#b0c9e8] leading-relaxed">
            Enterprise banking transaction security combining customer behavioural profiling,
            NetworkX graph intelligence, and explainable ML risk assessment.
          </p>

          <div className="mt-6 grid grid-cols-3 gap-2.5 text-left">
            <div className="p-2.5 rounded-lg bg-[#1B3A57]/60 border border-[#244b70]">
              <Activity className="w-4 h-4 text-[#38BDF8] mb-1.5" />
              <p className="text-[11px] font-semibold text-white">Behavioural</p>
              <p className="text-[10px] text-[#829AB1]">Velocity &amp; z-score</p>
            </div>
            <div className="p-2.5 rounded-lg bg-[#1B3A57]/60 border border-[#244b70]">
              <Network className="w-4 h-4 text-[#38BDF8] mb-1.5" />
              <p className="text-[11px] font-semibold text-white">Graph Intel</p>
              <p className="text-[10px] text-[#829AB1]">Cycles &amp; mule hubs</p>
            </div>
            <div className="p-2.5 rounded-lg bg-[#1B3A57]/60 border border-[#244b70]">
              <Cpu className="w-4 h-4 text-[#38BDF8] mb-1.5" />
              <p className="text-[11px] font-semibold text-white">Explainable ML</p>
              <p className="text-[10px] text-[#829AB1]">Auditable risk</p>
            </div>
          </div>
        </div>

        {/* Security Footer */}
        <div className="relative z-10 flex items-center justify-between text-[11px] font-mono text-[#829AB1] border-t border-[#1B3A57] pt-4">
          <span>Argon2id · HttpOnly Session · CSRF Protected</span>
          <span>MySQL 8.x</span>
        </div>
      </div>

      {/* Right Authentication Panel (~52%) */}
      <div className="flex flex-1 items-center justify-center bg-sentinel-canvas px-4 py-10">
        <div className="w-full max-w-md space-y-6 animate-fade-in">
          {/* Mobile branding header */}
          <div className="flex flex-col items-center text-center md:hidden space-y-2">
            <div className="w-11 h-11 rounded-lg bg-sentinel-primary flex items-center justify-center shadow-sm">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-xl font-semibold text-sentinel-textPrimary">Trust every transaction.</h1>
          </div>

          {/* Login card */}
          <div className="bg-sentinel-surface rounded-xl shadow-sm border border-sentinel-borderDefault p-6 sm:p-7">
            <div className="mb-5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-sentinel-primary">
                Analyst Workspace
              </p>
              <h2 className="text-xl font-semibold text-sentinel-textPrimary mt-0.5">
                Sign In to Sentinel
              </h2>
              <p className="text-xs text-sentinel-textSecondary mt-1">
                Enter your analyst username or email address to continue
              </p>
            </div>

            {bannerMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-lg bg-risk-criticalBg border border-risk-criticalBorder text-xs text-risk-critical mb-4"
              >
                <AlertCircle className="w-4 h-4 text-risk-critical flex-shrink-0 mt-0.5" />
                <p className="leading-relaxed font-medium">{bannerMessage}</p>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate aria-label="Sign In Form" className="space-y-4">
              <FormField
                id="login_identifier"
                label="Username or Email"
                required
                error={identifierHasError ? errors.identifier : undefined}
                hint="Use an email (e.g. analyst@bank.com) or username (min 3 chars)"
              >
                <div className="relative">
                  <User className="w-4 h-4 text-sentinel-textMuted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login_identifier"
                    type="text"
                    autoComplete="username"
                    disabled={isSubmitting}
                    placeholder="analyst@bank.com or j_sharma"
                    value={values.identifier}
                    onChange={e => handleChange('identifier', e.target.value)}
                    onBlur={() => handleBlur('identifier')}
                    aria-required="true"
                    aria-invalid={identifierHasError}
                    aria-describedby={identifierHasError ? 'login_identifier-error' : 'login_identifier-hint'}
                    className={`input pl-9 ${identifierHasError ? 'border-risk-critical focus:ring-risk-critical/25' : ''}`}
                  />
                </div>
              </FormField>

              <FormField
                id="login_password"
                label="Password"
                required
                error={passwordHasError ? errors.password : undefined}
                hint="Minimum 6 characters"
              >
                <div className="relative">
                  <Lock className="w-4 h-4 text-sentinel-textMuted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login_password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    disabled={isSubmitting}
                    placeholder="Enter your password"
                    value={values.password}
                    onChange={e => handleChange('password', e.target.value)}
                    onBlur={() => handleBlur('password')}
                    aria-required="true"
                    aria-invalid={passwordHasError}
                    aria-describedby={passwordHasError ? 'login_password-error' : 'login_password-hint'}
                    className={`input pl-9 pr-10 ${passwordHasError ? 'border-risk-critical focus:ring-risk-critical/25' : ''}`}
                  />
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setShowPassword(prev => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 right-0 px-3 flex items-center justify-center text-sentinel-textMuted hover:text-sentinel-textPrimary focus:outline-none transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </FormField>

              <div className="flex items-center gap-3 pt-2 border-t border-sentinel-borderSubtle">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-primary flex-1 justify-center h-9 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Signing in…
                    </>
                  ) : (
                    <>
                      <LogIn className="w-3.5 h-3.5" /> Sign In
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleFormReset}
                  className="btn-secondary h-9 disabled:opacity-60"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
              </div>
            </form>
          </div>

          <p className="text-center text-xs text-sentinel-textSecondary">
            Sentinel Banking Fraud Intelligence · Protected Session Portal
          </p>
        </div>
      </div>
    </div>
  )
}
