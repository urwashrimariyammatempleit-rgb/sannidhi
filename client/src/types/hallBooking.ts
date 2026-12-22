export type HallBookingPaymentMode =
  | 'CASH'
  | 'CHEQUE'
  | 'ONLINE'
  | 'POS'
  | 'ADVANCE_BOOKING'
  | 'PARTIAL_PAYMENT'

export type HallBooking = {
  id: string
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
  lines: Array<{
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
  }>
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
  paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID'
  createdByUserId?: string
  createdAt: string
  status?: 'ACTIVE' | 'CANCELLED'
  cancelledAt?: string
  cancelledByUserId?: string
  cancellationReason?: string
}
