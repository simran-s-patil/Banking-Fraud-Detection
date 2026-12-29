import { useAuth } from '../context/AuthContext'
import { responseVisible } from '../response/access'
import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ArrowLeft, Users, ArrowLeftRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { Card, CardHeader, CardBody } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import EmptyState from '../components/ui/EmptyState'
import ApiError from '../components/ui/ApiError'
import { Spinner } from '../components/ui/Spinner'
import { fetchCustomerDetail } from '../api/customers'
import type { CustomerDetailResponse } from '../types/api'

const TXN_PAGE_SIZE = 25

export default function CustomerDetail() {
  const { user } = useAuth()
  const { id } = useParams<{ id: string }>()
  const [detail, setDetail] = useState<CustomerDetailResponse | null>(null)
  const [txnOffset, setTxnOffset] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setTxnOffset(0)
  }, [id])

  useEffect(() => {
    if (!id) return
    let active = true
    setLoading(true)
    setError(null)
    fetchCustomerDetail(id, {
      transaction_limit: TXN_PAGE_SIZE,
      transaction_offset: txnOffset,
    })
      .then(data => {
        if (!active) return
        setDetail(data)
      })
      .catch(err => {
        if (!active) return
        setDetail(null)
        setError(err instanceof Error ? err.message : 'Failed to load customer details.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id, txnOffset])

  const totalTxns = detail?.transaction_total ?? 0
  const currentPage = Math.floor(txnOffset / TXN_PAGE_SIZE) + 1
  const totalPages = Math.max(1, Math.ceil(totalTxns / TXN_PAGE_SIZE))

  return (
    <div className="space-y-5 animate-fade-in max-w-6xl">
      <div className="flex items-center gap-3">
        <Link to="/customers" className="btn-secondary text-xs">
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </Link>
        <div>
          <h2 className="text-sm font-semibold text-sentinel-textPrimary">
            {detail ? `${detail.customer.FirstName} ${detail.customer.LastName}` : `Customer #${id}`}
          </h2>
          <p className="text-xs text-sentinel-textSecondary">
            Customer profile, linked bank accounts, and associated transaction history
          </p>
        </div>
      </div>

      {error && <ApiError type="error" message={error} />}

      {loading ? (
        <Card>
          <CardBody className="flex items-center justify-center py-12">
            <Spinner />
          </CardBody>
        </Card>
      ) : !detail ? (
        <Card>
          <CardBody>
            <EmptyState
              icon={<Users className="w-8 h-8" />}
              title="Customer not found"
              message={`No customer record found for ID #${id}.`}
            />
          </CardBody>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader
              title="Customer Profile"
              subtitle={`Customer ID #${detail.customer.CustomerID} · Registered ${new Date(detail.customer.CreatedAt).toLocaleDateString()}`}
            />
            <CardBody>
              <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Full Name</dt>
                  <dd className="font-semibold text-sentinel-textPrimary">
                    {detail.customer.FirstName} {detail.customer.LastName}
                  </dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Date of Birth</dt>
                  <dd className="font-mono text-sentinel-textPrimary">{detail.customer.DateOfBirth}</dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Email</dt>
                  <dd className="text-sentinel-textPrimary">{detail.customer.Email}</dd>
                </div>
                <div>
                  <dt className="text-sentinel-textSecondary mb-1">Phone</dt>
                  <dd className="font-mono text-sentinel-textPrimary">{detail.customer.Phone}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-sentinel-textSecondary mb-1">Address</dt>
                  <dd className="text-sentinel-textPrimary">{detail.customer.Address ?? '—'}</dd>
                </div>
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Linked Accounts"
              subtitle={`${detail.accounts.length} account${detail.accounts.length === 1 ? '' : 's'} held by customer`}
            />
            <CardBody className="p-0">
              {detail.accounts.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    icon={<Users className="w-6 h-6" />}
                    title="No linked accounts"
                    message="This customer does not currently hold any accounts."
                  />
                </div>
              ) : (
                <div className="table-container">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Account Number</th>
                        <th>Account Type</th>
                        <th className="text-right">Balance</th>
                        <th>Status</th>
                        <th>Opened</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.accounts.map(acc => (
                        <tr key={acc.AccountNumber}>
                          <td className="font-mono font-medium text-sentinel-textPrimary">
                            {acc.AccountNumber}
                            {responseVisible(import.meta.env.VITE_SENTINEL_RESPONSE, user?.role) &&
                              <Link className="block text-sky-700 underline" to={`/response?account=${acc.AccountNumber}`}>Fraud response</Link>}
                          </td>
                          <td className="text-xs text-sentinel-textSecondary">{acc.AccountType}</td>
                          <td className="text-right font-mono font-semibold text-sentinel-textPrimary tabular-nums">
                            ₹{Number(acc.Balance).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td><Badge value={acc.AccountStatus} /></td>
                          <td className="font-mono text-xs text-sentinel-textSecondary">
                            {new Date(acc.CreatedAt).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Associated Transactions"
              subtitle={`${totalTxns.toLocaleString('en-IN')} transaction${totalTxns === 1 ? '' : 's'} as sender or receiver`}
              action={
                totalTxns > TXN_PAGE_SIZE ? (
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      disabled={txnOffset === 0}
                      onClick={() => setTxnOffset(Math.max(0, txnOffset - TXN_PAGE_SIZE))}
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
                      disabled={txnOffset + detail.transactions.length >= totalTxns}
                      onClick={() => setTxnOffset(txnOffset + TXN_PAGE_SIZE)}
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
              {detail.transactions.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    icon={<ArrowLeftRight className="w-6 h-6" />}
                    title="No transactions found"
                    message="No transactions are associated with this customer's accounts."
                  />
                </div>
              ) : (
                <div className="table-container">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Timestamp</th>
                        <th>Channel</th>
                        <th>Sender</th>
                        <th>Receiver / Merchant</th>
                        <th className="text-right">Amount</th>
                        <th>Status</th>
                        <th>Risk</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.transactions.map(txn => (
                        <tr key={txn.TransactionID}>
                          <td className="font-mono">
                            <Link
                              to={`/transactions/${txn.TransactionID}`}
                              className="text-sentinel-primary hover:text-sentinel-primaryHover font-medium underline-offset-2 hover:underline"
                            >
                              #{txn.TransactionID}
                            </Link>
                          </td>
                          <td className="font-mono text-xs text-sentinel-textSecondary whitespace-nowrap">
                            {new Date(txn.TransactionTimestamp).toLocaleString()}
                          </td>
                          <td className="text-xs text-sentinel-textSecondary">
                            {txn.TransactionTypeName ?? `Type #${txn.TransactionTypeID}`}
                          </td>
                          <td className="font-mono text-xs text-sentinel-textPrimary">
                            {txn.SenderAccountNumber}
                          </td>
                          <td className="text-xs text-sentinel-textSecondary">
                            {txn.MerchantName ?? txn.ReceiverUPIID ?? txn.ReceiverAccountNumber ?? '—'}
                          </td>
                          <td className="text-right font-mono font-medium text-sentinel-textPrimary tabular-nums">
                            ₹{Number(txn.Amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td><Badge value={txn.Status} /></td>
                          <td><Badge value={txn.RiskStatus} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>
        </>
      )}
    </div>
  )
}
