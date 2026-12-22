export type HallBookingPaymentMode =
  | 'CASH'
  | 'CHEQUE'
  | 'ONLINE'
  | 'POS'
  | 'ADVANCE_BOOKING'
  | 'PARTIAL_PAYMENT'

export type HallBookingPaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID'

export type HallBookingLine = {
  hallId: string
  hallName: string
  floorId: string
  floorName: string
  chargeId: string
  chargeName: string
  baseAmountRupees: number
  cgstPercent: number
  cgstAmountRupees: number
  sgstPercent: number
  sgstAmountRupees: number
  lineTotalRupees: number
}

export type HallBooking = {
  id: string
  status?: 'ACTIVE' | 'CANCELLED'
  cancelledAt?: string
  cancelledByUserId?: string
  cancellationReason?: string
  receiptNumber: string
  bookingDate: string
  eventName: string
  firstName: string
  lastName: string
  mobileNumber: string
  city: string
  pincode: string
  address: string
  comments: string
  lines: HallBookingLine[]
  rentAmountRupees: number
  cgstAmountRupees: number
  sgstAmountRupees: number
  totalAmountRupees: number
  paymentMode: HallBookingPaymentMode
  bankId?: string
  bankName?: string
  bankAccountNumber?: string
  transactionReference?: string
  chequeNumber?: string
  chequeDate?: string
  amountPaidRupees: number
  balanceAmountRupees: number
  paymentStatus: HallBookingPaymentStatus
  createdByUserId?: string
  createdAt: string
}

export type NewHallBooking = {
  idempotencyKey: string
  bookingDate: string
  eventName: string
  firstName: string
  lastName: string
  mobileNumber: string
  city: string
  pincode: string
  address: string
  comments: string
  hallIds: string[]
  paymentMode: HallBookingPaymentMode
  bankId?: string
  transactionReference?: string
  chequeNumber?: string
  chequeDate?: string
  amountPaidRupees: number
}
