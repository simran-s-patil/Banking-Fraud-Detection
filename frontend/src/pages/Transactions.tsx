// Transactions page — interface shell
// No backend route exists yet for transaction listing.
// Displays an honest "not yet connected" state.

import { ArrowLeftRight, Search, Filter } from 'lucide-react'
import { Card, CardHeader, CardBody } from '../components/ui/Card'
import EmptyState from '../components/ui/EmptyState'
import ApiError from '../components/ui/ApiError'

export default function Transactions() {
  return (
    <div className="space-y-5 animate-fade-in">

      {/* Page header + controls (UI shell, inputs disabled until route exists) */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-sm font-semibold text-white">Transaction Monitor</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Browse and filter all transactions in the system
          </p>
        </div>
      </div>

      {/* Filter bar — disabled until API route exists */}
      <div className="card p-4 flex items-center gap-3 flex-wrap opacity-50 pointer-events-none select-none" aria-disabled="true">
        <div className="flex items-center gap-2 flex-1 min-w-48">
          <Search className="w-4 h-4 text-slate-500 flex-shrink-0" />
          <input
            className="input"
            placeholder="Search by transaction ID, account…"
            disabled
            aria-label="Search (not yet available)"
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-500" />
          <select className="select w-40" disabled aria-label="Risk status filter (not yet available)">
            <option>All Risk Levels</option>
            <option>HIGH</option>
            <option>MEDIUM</option>
            <option>LOW</option>
            <option>NOT_SCORED</option>
          </select>
          <select className="select w-44" disabled aria-label="Prediction filter (not yet available)">
            <option>All Predictions</option>
            <option>FRAUDULENT</option>
            <option>LEGITIMATE</option>
          </select>
        </div>
      </div>

      {/* Not-yet-connected notice */}
      <ApiError
        type="unavailable"
        message="GET /api/v1/transactions is not yet implemented in backend/main.py. The table will appear here once that route is added."
      />

      {/* Table shell */}
      <Card>
        <CardHeader
          title="Transactions"
          subtitle="20,000 synthetic records loaded in database"
        />
        <CardBody className="p-0">
          <EmptyState
            icon={<ArrowLeftRight className="w-8 h-8" />}
            title="No transaction data available"
            message="The transactions API route does not exist yet. Add GET /api/v1/transactions to backend/main.py and this table will populate automatically."
            variant="unavailable"
          />
        </CardBody>
      </Card>

    </div>
  )
}
