import type { SevedarDetails } from './sevedar.js'

export type DonationPaymentMode =
  | 'CASH'
  | 'CHEQUE'
  | 'ONLINE'
  | 'POS'
  | 'UPI'
  | 'ADVANCE_BOOKING'

export type NewDonationPaymentMode = 'CASH' | 'CHEQUE' | 'UPI' | 'POS'
export type DonationInType = 'AMOUNT'
export type DonationPaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID'

export type DonationBookingItemInput = {
  donationTypeId: string
  amountRupees: number
}

export type NewDonationBooking = {
  idempotencyKey: string
  sevedarId: string
  donationIn: DonationInType
  remarks: string
  paymentMode: NewDonationPaymentMode
  bankId?: string
  items: DonationBookingItemInput[]
}

export type DonationBookingItem = {
  id: string
  donationTypeId: string
  donationType: string
  quantity: number
  unitAmountRupees: number
  totalAmountRupees: number
  isCorpusFund: boolean
  ledgerName: string
  linkWithInventory: boolean
}

export type DonationPayment = {
  id: string
  mode: DonationPaymentMode
  bankId?: string
  bankName?: string
  bankAccountNumber?: string
  totalAmountRupees: number
  amountReceivedRupees: number
  balanceAmountRupees: number
  status: DonationPaymentStatus
  createdAt: string
}

export type DonationBooking = {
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
  donationIn?: DonationInType
  remarks?: string
  items: DonationBookingItem[]
  totalAmountRupees: number
  payment: DonationPayment
}

export type StoredDonationBooking = DonationBooking & {
  idempotencyKey: string
  requestFingerprint: string
}
