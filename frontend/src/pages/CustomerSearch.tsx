/**
 * Customer Management & Customer Intelligence
 * Connected to GET /api/v1/customers and links to /customers/:id.
 */
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Search, RotateCcw, Users, ChevronLeft, ChevronRight } from 'lucide-react'
import { useFormValidation } from '../hooks/useFormValidation'
import {
  positiveIntegerOrEmpty,
  nonNegativeNumberOrEmpty,
  requiredIntegerInRange,
  optionalString,
} from '../lib/validators'
import { FormField } from '../components/forms/FormField'
import { Card, CardHeader, CardBody } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import ApiError from '../components/ui/ApiError'
import EmptyState from '../components/ui/EmptyState'
import { Spinner } from '../components/ui/Spinner'
import { fetchCustomers, type CustomerSearchParams } from '../api/customers'
import type { CustomerAccount } from '../types/api'

type CustomerSearchForm = {
  search:        string
  customerId:    string
  accountNumber: string
  accountType:   string
  minBalance:    string
  maxBalance:    string
  limit:         string
}

const INITIAL: CustomerSearchForm = {
  search:        '',
  customerId:    '',
  accountNumber: '',
  accountType:   '',
  minBalance:    '',
  maxBalance:    '',
  limit:         '20',
}

export default function CustomerSearch() {
  const [searchParams] = useSearchParams()
  const initialSearch = searchParams.get('search')?.trim() ?? ''
  const initialForm: CustomerSearchForm = initialSearch
    ? { ...INITIAL, search: initialSearch }
    : INITIAL
  const initialQuery: CustomerSearchParams = initialSearch
    ? { search: initialSearch, limit: 20, offset: 0 }
    : { limit: 20, offset: 0 }

  const { values, errors, touched, handleChange, handleBlur, handleReset, validate } =
    useFormValidation<CustomerSearchForm>(initialForm, {
      search:        optionalString('Name / Email / Phone', 100),
      customerId:    positiveIntegerOrEmpty('Customer ID'),
      accountNumber: positiveIntegerOrEmpty('Account Number'),
      minBalance:    nonNegativeNumberOrEmpty('Minimum Balance'),
      maxBalance: (val, all) => {
        const baseErr = nonNegativeNumberOrEmpty('Maximum Balance')(val)
        if (baseErr) return baseErr
        if (val.trim() && all.minBalance.trim()) {
          if (Number(val) < Number(all.minBalance))
            return 'Maximum Balance must be greater than or equal to Minimum Balance.'
        }
        return undefined
      },
      limit: requiredIntegerInRange('Rows Per Page', 1, 200),
    })

  const [results, setResults] = useState<CustomerAccount[]>([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [activeParams, setActiveParams] = useState<CustomerSearchParams>(initialQuery)
  const [loading, setLoading] = useState(true)
  const [apiError, setApiError] = useState<string | null>(null)
  const [hasSearched, setHasSearched] = useState(Boolean(initialSearch))

  async function loadCustomers(params: CustomerSearchParams) {
    setLoading(true)
    setApiError(null)
    try {
      const data = await fetchCustomers(params)
      setResults(data.customers)
      setTotal(data.total ?? data.customers.length)
      setOffset(data.offset ?? params.offset ?? 0)
      setPageSize(data.limit ?? params.limit ?? 20)
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to load customers.')
      setResults([])
      setTotal(0)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadCustomers(initialQuery)
  }, [])

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!validate()) return
    setHasSearched(true)
    const params: CustomerSearchParams = {
      search:         values.search.trim() || undefined,
      customer_id:    values.customerId ? Number(values.customerId) : undefined,
      account_number: values.accountNumber ? Number(values.accountNumber) : undefined,
      account_type:   values.accountType || undefined,
      min_balance:    values.minBalance ? Number(values.minBalance) : undefined,
      max_balance:    values.maxBalance ? Number(values.maxBalance) : undefined,
      limit:          Number(values.limit),
      offset:         0,
    }
    setActiveParams(params)
    void loadCustomers(params)
  }

  function handleFormReset() {
    handleReset()
    setHasSearched(false)
    const params = { limit: 20, offset: 0 }
    setActiveParams(params)
    void loadCustomers(params)
  }

  function handlePageChange(nextOffset: number) {
    const params = { ...activeParams, offset: nextOffset }
    setActiveParams(params)
    void loadCustomers(params)
  }

  const fieldProps = (name: keyof CustomerSearchForm) => ({
    value:    values[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      handleChange(name, e.target.value),
    onBlur:   () => handleBlur(name),
    id:       name,
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
    className: `input ${errors[name] && touched[name] ? 'border-risk-critical focus:ring-risk-critical/25' : ''}`,
  })

  const currentPage = Math.floor(offset / Math.max(1, pageSize)) + 1
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)))
  const rangeStart = total === 0 ? 0 : offset + 1
  const rangeEnd = offset + results.length

  const activeOnPage = results.filter(r => r.AccountStatus === 'ACTIVE').length
  const pageBalanceSum = results.reduce((sum, r) => sum + Number(r.Balance || 0), 0)
  const uniqueCustOnPage = new Set(results.map(r => r.CustomerID)).size

  return (
    <div className="space-y-4 animate-fade-in max-w-7xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-risk-clearBg border border-risk-clearBorder">
            <Users className="w-4 h-4 text-risk-clear" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-sentinel-textPrimary">Customer Management &amp; Intelligence</h2>
            <p className="text-xs text-sentinel-textSecondary">
              Browse and search bank customers, linked accounts, balances, and transaction histories
            </p>
          </div>
        </div>
      </div>

      {/* Compact KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-sentinel-borderDefault rounded-xl p-3.5 shadow-sm relative overflow-hidden">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-sentinel-textSecondary">Matching Accounts</p>
          <p className="mono-kpi mt-1">{total.toLocaleString('en-IN')}</p>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-sentinel-primary" />
        </div>
        <div className="bg-white border border-sentinel-borderDefault rounded-xl p-3.5 shadow-sm relative overflow-hidden">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-sentinel-textSecondary">Active (Page)</p>
          <p className="mono-kpi mt-1 text-risk-clear">{activeOnPage}</p>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-risk-clear" />
        </div>
        <div className="bg-white border border-sentinel-borderDefault rounded-xl p-3.5 shadow-sm relative overflow-hidden">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-sentinel-textSecondary">Customers (Page)</p>
          <p className="mono-kpi mt-1">{uniqueCustOnPage}</p>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-risk-info" />
        </div>
        <div className="bg-white border border-sentinel-borderDefault rounded-xl p-3.5 shadow-sm relative overflow-hidden">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-sentinel-textSecondary">Page Balance Sum</p>
          <p className="mono-kpi mt-1 text-lg sm:text-xl">₹{pageBalanceSum.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</p>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-sentinel-primary" />
        </div>
      </div>

      {/* Compact Horizontal Lookup Toolbar */}
      <Card>
        <CardBody className="p-4">
          <form
            onSubmit={handleSubmit}
            noValidate
            aria-label="Customer Search Form"
            className="space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              <FormField
                id="search"
                label="Name, Email, or Phone"
                error={touched.search ? errors.search : undefined}
              >
                <input
                  type="text"
                  placeholder="e.g. Asha or @example.com"
                  {...fieldProps('search')}
                />
              </FormField>

              <FormField
                id="customerId"
                label="Customer ID"
                error={touched.customerId ? errors.customerId : undefined}
              >
                <input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="e.g. 42"
                  {...fieldProps('customerId')}
                />
              </FormField>

              <FormField
                id="accountNumber"
                label="Account Number"
                error={touched.accountNumber ? errors.accountNumber : undefined}
              >
                <input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="e.g. 100000000042"
                  {...fieldProps('accountNumber')}
                />
              </FormField>

              <FormField
                id="accountType"
                label="Account Type"
                error={touched.accountType ? errors.accountType : undefined}
              >
                <select {...fieldProps('accountType')} className="select">
                  <option value="">All Account Types</option>
                  <option value="Savings">Savings</option>
                  <option value="Current">Current</option>
                </select>
              </FormField>

              <FormField
                id="minBalance"
                label="Min Balance (₹)"
                error={touched.minBalance ? errors.minBalance : undefined}
              >
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="e.g. 1000.00"
                  {...fieldProps('minBalance')}
                />
              </FormField>

              <FormField
                id="maxBalance"
                label="Max Balance (₹)"
                error={touched.maxBalance ? errors.maxBalance : undefined}
              >
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="e.g. 500000.00"
                  {...fieldProps('maxBalance')}
                />
              </FormField>

              <FormField
                id="limit"
                label="Rows / Page"
                required
                error={touched.limit ? errors.limit : undefined}
              >
                <input
                  type="number"
                  min="1"
                  max="200"
                  step="1"
                  {...fieldProps('limit')}
                />
              </FormField>

              <div className="flex items-end gap-2">
                <button type="submit" className="btn-primary flex-1 justify-center">
                  <Search className="w-3.5 h-3.5" />
                  Search
                </button>
                <button type="button" onClick={handleFormReset} className="btn-secondary">
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={hasSearched ? 'Matching Customer Accounts' : 'Customer Accounts Directory'}
          subtitle={
            loading
              ? 'Loading…'
              : `Showing ${rangeStart}–${rangeEnd} of ${total.toLocaleString('en-IN')} account${total === 1 ? '' : 's'}`
          }
          action={
            total > pageSize ? (
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  disabled={loading || offset === 0}
                  onClick={() => handlePageChange(Math.max(0, offset - pageSize))}
                  className="btn-secondary h-7 px-2.5 text-xs"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <span className="font-mono text-sentinel-textSecondary">
                  Page {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={loading || offset + results.length >= total}
                  onClick={() => handlePageChange(offset + pageSize)}
                  className="btn-secondary h-7 px-2.5 text-xs"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : null
          }
        />
        <CardBody className="p-0">
          {apiError && (
            <div className="p-4">
              <ApiError type="error" message={apiError} />
            </div>
          )}
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Spinner />
            </div>
          ) : results.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<Users className="w-8 h-8" />}
                title="No matching customers"
                message="Try widening your search query, customer ID, account type, or balance range."
              />
            </div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Customer ID</th>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Phone</th>
                    <th>Account #</th>
                    <th>Type</th>
                    <th className="text-right">Balance</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {results.map(row => (
                    <tr key={`${row.CustomerID}-${row.AccountNumber}`}>
                      <td className="font-mono">
                        <Link
                          to={`/customers/${row.CustomerID}`}
                          className="text-sentinel-primary hover:text-sentinel-primaryHover font-medium underline-offset-2 hover:underline"
                        >
                          #{row.CustomerID}
                        </Link>
                      </td>
                      <td className="font-medium text-sentinel-textPrimary">
                        <Link
                          to={`/customers/${row.CustomerID}`}
                          className="hover:text-sentinel-primary"
                        >
                          {row.FirstName} {row.LastName}
                        </Link>
                      </td>
                      <td className="text-xs text-sentinel-textSecondary">{row.Email}</td>
                      <td className="font-mono text-xs text-sentinel-textSecondary">{row.Phone}</td>
                      <td className="font-mono text-xs text-sentinel-textPrimary">{row.AccountNumber}</td>
                      <td className="text-xs text-sentinel-textSecondary">{row.AccountType}</td>
                      <td className="text-right font-mono text-sentinel-textPrimary font-medium tabular-nums">
                        ₹{Number(row.Balance).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td>
                        <Badge value={row.AccountStatus} />
                      </td>
                      <td className="text-right">
                        <Link
                          to={`/customers/${row.CustomerID}`}
                          className="text-xs font-medium text-sentinel-primary hover:text-sentinel-primaryHover"
                        >
                          Profile
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  )
}
