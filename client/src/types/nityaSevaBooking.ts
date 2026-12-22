export type SevedarDetails = {
  firstName: string
  lastName: string
  primaryMobile: string
  address: string
  panCardNumber: string
  familyCode: string
}

export type Sevedar = SevedarDetails & {
  id: string
  createdAt: string
  updatedAt: string
}

export type NewSevedar = Pick<
  SevedarDetails,
  'firstName' | 'lastName' | 'primaryMobile' | 'address'
>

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
  items: NityaSevaBookingItem[]
  totalAmountRupees: number
  payment: NityaSevaPayment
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
  items: Array<{
    nityaSevaId: string
    quantity: number
    performanceDate: string
    customAmountRupees?: number
  }>
}
