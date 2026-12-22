import type { SevedarDetails } from './sevedar.js'

export type NityaSevaPaymentMode =
  | 'CASH'
  | 'CHEQUE'
  | 'UPI'
  | 'ADVANCE_BOOKING'

export type LegacyNityaSevaPaymentMode = 'ONLINE' | 'POS' | 'PARTIAL_PAYMENT'
export type StoredNityaSevaPaymentMode =
  | NityaSevaPaymentMode
  | LegacyNityaSevaPaymentMode

export type NityaSevaPaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID'

export type NityaSevaBookingItemInput = {
  nityaSevaId: string
  quantity: number
  performanceDate: string
  customAmountRupees?: number
}

export type NewNityaSevaBooking = {
  idempotencyKey: string
  sevedarId: string
  sevaInNameOf: string
  remarks: string
  sendPrasad: boolean
  paymentMode: NityaSevaPaymentMode
  bankId?: string
  amountReceivedRupees: number
  items: NityaSevaBookingItemInput[]
}

export type NityaSevaBookingItem = {
  id: string
  nityaSevaId: string
  deityId: string
  deityName: string
  sevaName: string
  tokenPrefix: string
  tokenNumber?: number
  performanceDate: string
  quantity: number
  unitAmountRupees: number
  totalAmountRupees: number
}

export type NityaSevaPayment = {
  id: string
  mode: StoredNityaSevaPaymentMode
  bankId?: string
  bankName?: string
  bankAccountNumber?: string
  totalAmountRupees: number
  amountReceivedRupees: number
  balanceAmountRupees: number
  status: NityaSevaPaymentStatus
  createdAt: string
}

export type NityaSevaBooking = {
  id: string
  createdByUserId?: string
  status?: 'ACTIVE' | 'CANCELLED'
  cancelledAt?: string
  cancelledByUserId?: string
  cancellationReason?: string
  receiptNumber: string
  createdAt: string
  sevedarId: string
  sevedar: SevedarDetails
  sevaInNameOf: string
  remarks: string
  sendPrasad: boolean
  items: NityaSevaBookingItem[]
  totalAmountRupees: number
  payment: NityaSevaPayment
}

export type StoredNityaSevaBooking = NityaSevaBooking & {
  idempotencyKey: string
  requestFingerprint: string
}

export type NityaSevaBookingReportFilters = {
  fromDate: string
  toDate: string
  deityId?: string
  nityaSevaId?: string
  search?: string
}

export type NityaSevaBookingPaymentSummary = {
  cash: number
  upi: number
  cheque: number
  other: number
  total: number
}
