export type Bank = {
  id: string
  bankName: string
  branch: string
  accountNumber: string
  ifscCode: string
  isActive: boolean
  isDefaultCouponBank?: boolean
  createdAt: string
  updatedAt: string
}

export type NewBank = {
  bankName: string
  branch: string
  accountNumber: string
  ifscCode: string
  isActive: boolean
  isDefaultCouponBank?: boolean
}

export type BankUpdate = Partial<NewBank>
