export type Actor = { user_id: number; username: string; role: 'FRAUD_ANALYST' | 'BANK_MANAGER' }
export type Action = 'HOLD' | 'RESTRICT' | 'RELEASE' | 'RECOVER'
export type Money = string | number
export type Proposal = {
  investigation_id: number; account_number: number; action: Action
  target_id?: number; amount?: Money; reason: string; idem: string
}
export type Decision = { version: number; reason: string }
export type Entry = {
  request_id: number; investigation_id: number; account_number: number; transaction_id: number
  action: Action; target_id?: number; amount?: Money; reason: string; status: string
  maker_id: number; maker: string; created_at: string; version: number
  checker_id?: number; checker?: string; decision?: string; decision_reason?: string; decided_at?: string
}
export type Position = Pick<Entry,'investigation_id'|'account_number'|'transaction_id'|'amount'|'action'|'status'> & {
  open_id: number; original_amount: Money; activated_at: string; closed_at?: string; closed_by?: number
  recovered: Money; outstanding: Money; settlement_reason?: string; performed_by?: number
  settlement_action?: Action
}
export type EventRow = Pick<Entry,'request_id'|'account_number'|'investigation_id'|'action'|'amount'|'target_id'|'reason'> & {
  audit_id: number; actor_id: number; actor: string; event: string; occurred_at: string
  previous_state?: string; new_state: string
}
export type Snapshot = {
  requests: Record<string,string>
  positions: Pick<Position,'open_id'|'account_number'|'action'|'amount'|'status'>[]
}
export type Totals = {
  pending: number; approved: number; rejected: number; holds: number
  restrictions: number; outstanding: Money; recovered: Money
}
export type Page<T> = { items: T[]; total: number }
export type Params = Record<string,string | number>
export interface Transport {
  get<T>(path: string, params?: Params): Promise<T>
  post(path: string, data: Proposal | Decision): Promise<{request_id:number}>
}
