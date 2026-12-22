import type { SevedarDetails } from './nityaSevaBooking'

export type MiscellaneousReceiptPaymentMode = 'CASH' | 'UPI' | 'ONLINE' | 'CHEQUE'
export type MiscellaneousReceiptPaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID'

export type MiscellaneousReceipt = {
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
  remarks: string
  items: Array<{
    id: string
    itemId: string
    itemName: string
    incomeHead: string
    amountRupees: number
  }>
  totalAmountRupees: number
  payment: {
    id: string
    mode: MiscellaneousReceiptPaymentMode
    bankId?: string
    bankName?: string
    bankAccountNumber?: string
    transactionReference?: string
    chequeNumber?: string
    chequeDate?: string
    totalAmountRupees: number
    amountReceivedRupees: number
    balanceAmountRupees: number
    status: MiscellaneousReceiptPaymentStatus
    createdAt: string
  }
}

export type NewMiscellaneousReceipt = {
  idempotencyKey: string
  sevedarId: string
  remarks: string
  paymentMode: MiscellaneousReceiptPaymentMode
  bankId?: string
  transactionReference?: string
  chequeNumber?: string
  chequeDate?: string
  amountReceivedRupees: number
  items: Array<{ itemId: string; amountRupees: number }>
}
