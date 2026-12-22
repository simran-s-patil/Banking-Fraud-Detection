// Investigations page — shell
// GET /api/v1/investigations does not exist yet.

import { Search } from 'lucide-react'
import { Card, CardHeader, CardBody } from '../components/ui/Card'
import EmptyState from '../components/ui/EmptyState'
import ApiError from '../components/ui/ApiError'

const COLUMNS = ['OPEN', 'IN_PROGRESS', 'RESOLVED']

export default function Investigations() {
  return (
    <div className="space-y-5 animate-fade-in">

      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-sm font-semibold text-white">Investigation Board</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track fraud investigations from open to resolved
          </p>
        </div>
      </div>

      <ApiError
        type="unavailable"
        message="GET /api/v1/investigations is not yet implemented in backend/main.py. The board will populate once that route is added."
      />

      {/* Kanban shell — visual layout preview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 opacity-40 pointer-events-none select-none" aria-disabled="true">
        {COLUMNS.map(col => (
          <Card key={col}>
            <CardHeader
              title={col.replace(/_/g, ' ')}
              subtitle="0 investigations"
            />
            <CardBody className="p-0">
              <EmptyState
                icon={<Search className="w-6 h-6" />}
                title={`No ${col.toLowerCase().replace(/_/g, ' ')} investigations`}
                message="Connect the backend route to see investigations here."
                variant="unavailable"
              />
            </CardBody>
          </Card>
        ))}
      </div>

    </div>
  )
}
