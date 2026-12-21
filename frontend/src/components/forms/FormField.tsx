/**
 * FormField — labelled input container with accessible error display.
 */
import type { ReactNode } from 'react'

interface FormFieldProps {
  id:        string
  label:     string
  required?: boolean
  error?:    string
  hint?:     string
  children:  ReactNode
  className?: string
}

export function FormField({
  id, label, required, error, hint, children, className = '',
}: FormFieldProps) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <label
        htmlFor={id}
        className="block text-xs font-semibold text-sentinel-textPrimary"
      >
        {label}
        {required && (
          <span className="ml-1 text-risk-critical" aria-label="required">*</span>
        )}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-[11px] text-sentinel-textSecondary">{hint}</p>
      )}
      {error && (
        <p
          id={`${id}-error`}
          role="alert"
          className="text-xs text-risk-critical flex items-start gap-1"
        >
          <span className="mt-0.5 flex-shrink-0" aria-hidden>⚠</span>
          {error}
        </p>
      )}
    </div>
  )
}

interface FormSectionProps {
  title:     string
  subtitle?: string
  children:  ReactNode
  className?: string
}

export function FormSection({ title, subtitle, children, className = '' }: FormSectionProps) {
  return (
    <fieldset className={`space-y-4 ${className}`}>
      <legend className="sr-only">{title}</legend>
      <div className="flex items-center gap-3 pb-2.5 border-b border-sentinel-borderDefault">
        <div>
          <p className="text-[11px] font-bold text-sentinel-textPrimary uppercase tracking-wider">{title}</p>
          {subtitle && <p className="text-xs text-sentinel-textSecondary mt-0.5">{subtitle}</p>}
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {children}
      </div>
    </fieldset>
  )
}

interface NotConnectedBannerProps {
  route: string
  method?: string
}

export function NotConnectedBanner({ route, method = 'GET' }: NotConnectedBannerProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-start gap-3 p-3.5 rounded-lg bg-risk-warningBg border border-risk-warningBorder"
    >
      <span className="text-risk-warning text-base flex-shrink-0" aria-hidden>⚠</span>
      <div>
        <p className="text-xs font-semibold text-risk-warning">Backend route not yet connected</p>
        <p className="text-xs text-amber-800 mt-0.5">
          <code className="font-mono bg-amber-100 px-1 rounded">{method} {route}</code>{' '}
          is not yet wired in <code className="font-mono bg-amber-100 px-1 rounded">backend/main.py</code>.
        </p>
      </div>
    </div>
  )
}

interface SuccessBannerProps { message: string }
export function SuccessBanner({ message }: SuccessBannerProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-start gap-3 p-3.5 rounded-lg bg-risk-clearBg border border-risk-clearBorder"
    >
      <span className="text-risk-clear text-base flex-shrink-0" aria-hidden>✓</span>
      <p className="text-xs font-medium text-risk-clear">{message}</p>
    </div>
  )
}

interface ErrorBannerProps { message: string }
export function ErrorBanner({ message }: ErrorBannerProps) {
  return (
    <div
      role="alert"
      aria-live="assertive"
      className="flex items-start gap-3 p-3.5 rounded-lg bg-risk-criticalBg border border-risk-criticalBorder"
    >
      <span className="text-risk-critical text-base flex-shrink-0" aria-hidden>✕</span>
      <p className="text-xs font-medium text-risk-critical">{message}</p>
    </div>
  )
}
