import type { SevedarDetails } from './sevedar.js'

export type MiscellaneousReceiptPaymentMode = 'CASH' | 'UPI' | 'ONLINE' | 'CHEQUE'
export type MiscellaneousReceiptPaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID'

export type MiscellaneousReceiptItemInput = {
  itemId: string
  amountRupees: number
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
  items: MiscellaneousReceiptItemInput[]
}

export type MiscellaneousReceiptItem = {
  id: string
  itemId: string
  itemName: string
  incomeHead: string
  amountRupees: number
}

export type MiscellaneousReceiptPayment = {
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

export type MiscellaneousReceipt = {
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
  remarks: string
  items: MiscellaneousReceiptItem[]
  totalAmountRupees: number
  payment: MiscellaneousReceiptPayment
}

export type StoredMiscellaneousReceipt = MiscellaneousReceipt & {
  idempotencyKey: string
  requestFingerprint: string
}
