import type {
  NityaSevaPaymentMode,
  NityaSevaPaymentStatus,
  SevedarDetails,
} from './nityaSevaBooking'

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

export type ShashwathaSevaBooking = {
  id: string
  status?: 'ACTIVE' | 'CANCELLED'
  cancelledAt?: string
  cancelledByUserId?: string
  cancellationReason?: string
  createdByUserId?: string
  receiptNumber: string
  createdAt: string
  sevedarId: string
  sevedar: SevedarDetails
  sevaInNameOf: string
  remarks: string
  sendPrasad: boolean
  items: ShashwathaSevaBookingItem[]
  totalAmountRupees: number
  payment: {
    id: string
    mode: NityaSevaPaymentMode
    bankId?: string
    bankName?: string
    bankAccountNumber?: string
    totalAmountRupees: number
    amountReceivedRupees: number
    balanceAmountRupees: number
    status: NityaSevaPaymentStatus
    createdAt: string
  }
}

export type NewShashwathaSevaBooking = {
  idempotencyKey: string
  sevedarId: string
  sevaInNameOf: string
  remarks: string
  sendPrasad: boolean
  paymentMode: NityaSevaPaymentMode
  bankId?: string
  amountReceivedRupees: number
  items: Array<{
    shashwathaSevaId: string
    quantity: number
    performanceDate: string
    customAmountRupees?: number
  }>
}
