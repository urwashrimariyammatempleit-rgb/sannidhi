export const couponFunctionKeys = [
  'F1',
  'F2',
  'F3',
  'F4',
  'F5',
  'F6',
  'F7',
  'F8',
  'F9',
  'F10',
  'F11',
  'F12',
] as const

export type CouponFunctionKey = (typeof couponFunctionKeys)[number]

export type Coupon = {
  id: string
  serialPrefix: string
  nameKn: string
  groupId: string | null
  groupName: string | null
  deityId: string | null
  deityName: string | null
  functionKey: CouponFunctionKey | null
  bhatSevaPaymentRupees: number
  rateRupees: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export type NewCoupon = {
  serialPrefix: string
  nameKn: string
  deityId: string
  functionKey: CouponFunctionKey | null
  bhatSevaPaymentRupees: number
  rateRupees: number
  isActive: boolean
}

export type CouponUpdate = Partial<NewCoupon> & { groupId?: string }

export type CouponGroup = {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

export type NewCouponGroup = {
  name: string
}

export type CouponGroupUpdate = Partial<NewCouponGroup>

export function isValidCouponSerialPrefix(value: unknown): value is string {
  return typeof value === 'string' && /^C[1-9]\d{0,4}$/.test(value)
}
