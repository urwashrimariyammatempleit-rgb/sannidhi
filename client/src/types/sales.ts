export type SalesPaymentMethod = 'cash' | 'upi'

export type SalesItem = {
  id: string
  name: string
  priceRupees: number
  gstPercent: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export type NewSalesItem = {
  name: string
  priceRupees: number
  gstPercent: number
  isActive: boolean
}

export type SalesItemUpdate = Partial<NewSalesItem>

export type SalesTransactionItem = {
  salesItemId: string
  itemName: string
  quantity: number
  unitPriceRupees: number
  gstPercent: number
  taxableRupees: number
  gstRupees: number
  totalRupees: number
}

export type SalesTransaction = {
  id: string
  createdByUserId?: string
  cancelledAt?: string
  cancelledByUserId?: string
  cancellationReason?: string
  receiptNumber: string
  createdAt: string
  items: SalesTransactionItem[]
  taxableAmountRupees: number
  gstAmountRupees: number
  totalAmountRupees: number
  paymentMethod: SalesPaymentMethod
  bankId?: string
  bankName?: string
  bankAccountNumber?: string
  status: 'ACTIVE' | 'CANCELLED'
}

export type NewSalesTransaction = {
  idempotencyKey: string
  paymentMethod: SalesPaymentMethod
  bankId?: string
  items: Array<{ salesItemId: string; quantity: number }>
}
