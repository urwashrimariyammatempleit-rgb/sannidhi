import { apiBaseUrl } from '@/services/deities'

export type DashboardIncomeRow = {
  module: 'nitya' | 'shashwatha' | 'donation' | 'miscellaneous' | 'coupons' | 'sales' | 'hall'
  name: string
  receiptFrom: string
  receiptTo: string
  cash: number
  cheque: number
  online: number
  pos: number
  upi: number
  amount: number
}

export type DashboardIncomeResult = {
  isAdmin: boolean
  staffUserId: string | null
  users: Array<{ id: string; name: string }>
  rows: DashboardIncomeRow[]
  grandTotal: Omit<DashboardIncomeRow, 'module' | 'name' | 'receiptFrom' | 'receiptTo'>
}

export async function getDashboardIncome(filters: {
  fromDate: string
  toDate: string
  mode: string
  userId: string
}): Promise<DashboardIncomeResult> {
  const params = new URLSearchParams(filters)
  const response = await fetch(`${apiBaseUrl}/dashboard/income?${params.toString()}`, {
    cache: 'no-store',
  })
  const payload = await response.json() as DashboardIncomeResult & { error?: string }
  if (!response.ok) throw new Error(payload.error ?? 'Unable to load dashboard income.')
  return payload
}
