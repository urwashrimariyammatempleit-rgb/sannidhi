export type PaymentMethod = 'cash' | 'upi'
export type CouponTransactionStatus = 'ACTIVE' | 'CANCELLED'

export type CouponTransactionItem = {
  couponId: string
  couponName: string
  groupName: string | null
  quantity: number
  unitPriceRupees: number
  totalRupees: number
  couponNumbers?: string[]
}

export type CouponTransaction = {
  id: string
  createdByUserId?: string
  cancelledAt?: string
  cancelledByUserId?: string
  cancellationReason?: string
  receiptNumber: string
  createdAt: string
  items: CouponTransactionItem[]
  totalAmountRupees: number
  paymentMethod: PaymentMethod
  bankId: string | null
  bankName?: string
  bankAccountNumber?: string
  status: CouponTransactionStatus
}

export type NewCouponTransactionItem = {
  couponId: string
  quantity: number
}

export type NewCouponTransaction = {
  idempotencyKey: string
  paymentMethod: PaymentMethod
  bankId: string | null
  items: NewCouponTransactionItem[]
}

export type StoredCouponTransaction = Omit<CouponTransaction, 'status' | 'bankId'> & {
  status?: CouponTransactionStatus
  bankId?: string | null
  idempotencyKey: string
  requestFingerprint: string
}
