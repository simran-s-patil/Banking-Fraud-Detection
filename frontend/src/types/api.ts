/**
 * TypeScript interfaces for every API response shape
 * used by the confirmed FastAPI endpoints.
 *
 * Only types for GET /api/v1/health and GET /api/v1/overview/metrics
 * are marked as "live". All other types are stubs for future wiring.
 */

// ─── LIVE: GET /api/v1/health ─────────────────────────────────────────────
export interface HealthResponse {
  status:             'healthy' | 'unhealthy'
  database_connected: boolean
  mysql_version:      string
  timestamp:          string   // ISO-8601 UTC
}

// ─── LIVE: GET /api/v1/overview/metrics ───────────────────────────────────
export interface MetricsResponse {
  total_transactions:      number
  total_customers:         number
  fraudulent_transactions: number
  legitimate_transactions: number
  fraud_rate:              number  // percentage, e.g. 3.00
  high_risk_transactions:  number
  open_alerts:             number
}

// ─── STUB: Transaction (not yet connected) ────────────────────────────────
export type TransactionStatus    = 'PENDING' | 'SUCCESS' | 'FAILED' | 'REVERSED'
export type FraudPrediction      = 'LEGITIMATE' | 'FRAUDULENT'
export type RiskStatus           = 'NOT_SCORED' | 'LOW' | 'MEDIUM' | 'HIGH'

export interface Transaction {
  TransactionID:         number
  TransactionTimestamp:  string
  Amount:                number
  Status:                TransactionStatus
  SenderAccountNumber:   number
  SenderCustomerID?:     number | null
  SenderAccountType?:    string | null
  ReceiverAccountNumber: number | null
  ReceiverUPIID:         string | null
  TransactionTypeID:     number
  TransactionTypeName?:  string | null
  MerchantID:            number | null
  MerchantName?:         string | null
  MerchantCategory?:     string | null
  DeviceID?:             string | null
  IPAddress?:            string | null
  Location?:             string | null
  CardReferenceToken?:   string | null
  FraudScore:            number | null
  FraudPrediction:       FraudPrediction | null
  RiskStatus:            RiskStatus
  ModelVersion?:         string | null
}

// ─── STUB: Fraud Alert (not yet connected) ────────────────────────────────
export type AlertReviewStatus =
  | 'OPEN'
  | 'UNDER_REVIEW'
  | 'FALSE_POSITIVE'
  | 'CONFIRMED_FRAUD'
  | 'CLOSED'

export interface FraudAlert {
  AlertID:              number
  TransactionID:        number
  AlertDate:            string
  RiskScoreAtAlert:     number
  AlertReason:          string
  ReviewStatus:         AlertReviewStatus
  TransactionTimestamp: string
  Amount:               number
  SenderAccountNumber:  number
  FraudScore:           number | null
  FraudPrediction:      FraudPrediction | null
  RiskStatus?:          RiskStatus | null
  ModelVersion?:        string | null
  TransactionTypeName?: string | null
  MerchantName?:        string | null
  InvestigationID?:     number | null
}

// ─── STUB: Investigation (not yet connected) ──────────────────────────────
export type InvestigationOutcome =
  | 'PENDING'
  | 'CONFIRMED_FRAUD'
  | 'FALSE_POSITIVE'
  | 'INCONCLUSIVE'

export type ResolutionStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED'

export interface Investigation {
  InvestigationID:  number
  AlertID:          number
  InvestigatorName: string
  StartDate:        string
  ResolutionDate:   string | null
  Notes:            string | null
  Outcome:          InvestigationOutcome
  ResolutionStatus: ResolutionStatus
  TransactionID:    number
  RiskScoreAtAlert: number
  AlertReason:      string
  ReviewStatus:     AlertReviewStatus
  TransactionTimestamp: string
  Amount:           number
  SenderAccountNumber:  number
}

// ─── LIVE: Customer + Account Search & Profile ────────────────────────────
export interface CustomerAccount {
  CustomerID:    number
  FirstName:     string
  LastName:      string
  Email:         string
  Phone:         string
  AccountNumber: number
  AccountType:   string
  Balance:       number
  AccountStatus: 'ACTIVE' | 'DORMANT' | 'FROZEN' | 'CLOSED'
  CreatedAt:     string
}

export interface CustomerProfile {
  CustomerID:  number
  FirstName:   string
  LastName:    string
  DateOfBirth: string
  Email:       string
  Phone:       string
  Address:     string | null
  CreatedAt:   string
}

export interface CustomerAccountItem {
  AccountNumber: number
  CustomerID:    number
  AccountType:   string
  Balance:       number
  AccountStatus: 'ACTIVE' | 'DORMANT' | 'FROZEN' | 'CLOSED'
  CreatedAt:     string
}

export interface CustomerDetailResponse {
  customer:          CustomerProfile
  accounts:          CustomerAccountItem[]
  transactions:      Transaction[]
  transaction_total: number
}

export interface TransactionHistoryItem {
  TransactionID:        number
  TransactionTimestamp: string
  Amount:               number
  TransactionTypeName:  string
  SenderAccountNumber:  number
  SenderCustomerID:     number
  ReceiverAccountNumber: number | null
  ReceiverUPIID:        string | null
  MerchantCategory:     string | null
  Location:             string | null
}
