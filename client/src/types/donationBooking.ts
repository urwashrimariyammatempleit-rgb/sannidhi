import type { SevedarDetails } from './nityaSevaBooking'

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

export type DonationBooking = {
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
  donationIn?: DonationInType
  remarks?: string
  items: DonationBookingItem[]
  totalAmountRupees: number
  payment: {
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
}

export type NewDonationBooking = {
  idempotencyKey: string
  sevedarId: string
  donationIn: DonationInType
  remarks: string
  paymentMode: NewDonationPaymentMode
  bankId?: string
  items: Array<{
    donationTypeId: string
    amountRupees: number
  }>
}
