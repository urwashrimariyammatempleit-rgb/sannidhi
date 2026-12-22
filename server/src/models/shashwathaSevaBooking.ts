import type { SevedarDetails } from './sevedar.js'

export type ShashwathaSevaPaymentMode =
  | 'CASH'
  | 'CHEQUE'
  | 'UPI'
  | 'ADVANCE_BOOKING'

export type ShashwathaSevaPaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID'

export type ShashwathaSevaBookingItemInput = {
  shashwathaSevaId: string
  quantity: number
  performanceDate: string
  customAmountRupees?: number
}

export type NewShashwathaSevaBooking = {
  idempotencyKey: string
  sevedarId: string
  sevaInNameOf: string
  remarks: string
  sendPrasad: boolean
  paymentMode: ShashwathaSevaPaymentMode
  bankId?: string
  amountReceivedRupees: number
  items: ShashwathaSevaBookingItemInput[]
}

export type ShashwathaSevaBookingItem = {
  id: string
  shashwathaSevaId: string
  deityId: string
  deityName: string
  sevaName: string
  tokenPrefix: string
  performanceDate: string
  quantity: number
  unitAmountRupees: number
  totalAmountRupees: number
}

export type ShashwathaSevaPayment = {
  id: string
  mode: ShashwathaSevaPaymentMode
  bankId?: string
  bankName?: string
  bankAccountNumber?: string
  totalAmountRupees: number
  amountReceivedRupees: number
  balanceAmountRupees: number
  status: ShashwathaSevaPaymentStatus
  createdAt: string
}

export type ShashwathaSevaBooking = {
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
  items: ShashwathaSevaBookingItem[]
  totalAmountRupees: number
  payment: ShashwathaSevaPayment
}

export type StoredShashwathaSevaBooking = ShashwathaSevaBooking & {
  idempotencyKey: string
  requestFingerprint: string
}
