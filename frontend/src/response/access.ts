export function isResponseStaff(role?: string): role is 'FRAUD_ANALYST' | 'BANK_MANAGER' {
  return role === 'FRAUD_ANALYST' || role === 'BANK_MANAGER'
}

export function responseVisible(flag: string | undefined, role?: string) {
  return flag === '1' && isResponseStaff(role)
}
