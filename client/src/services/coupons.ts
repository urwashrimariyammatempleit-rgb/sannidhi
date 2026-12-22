import type {
  Coupon,
  CouponGroup,
  CouponGroupUpdate,
  CouponUpdate,
  NewCoupon,
  NewCouponGroup,
} from '@/types/coupon'
import type { CouponTransaction, NewCouponTransaction } from '@/types/couponTransaction'

const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api').replace(
  /\/$/,
  '',
)
const couponsUrl = `${apiBaseUrl}/coupons`
const couponGroupsUrl = `${apiBaseUrl}/coupon-groups`
const couponTransactionsUrl = `${apiBaseUrl}/coupon-transactions`

export class CouponApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CouponApiError'
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: 'no-store',
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  })

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    if (response.ok) {
      throw new CouponApiError('The coupon service returned an invalid response.')
    }
  }

  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof payload.error === 'string'
        ? payload.error
        : `Coupon service request failed (${response.status}).`
    throw new CouponApiError(message)
  }

  return payload as T
}

export async function getCoupons(activeOnly = false): Promise<Coupon[]> {
  const path = activeOnly ? '/active' : ''
  const result = await request<{ coupons: Coupon[] }>(`${couponsUrl}${path}`)
  return result.coupons
}

export async function createCoupon(coupon: NewCoupon): Promise<Coupon> {
  const result = await request<{ coupon: Coupon }>(couponsUrl, {
    method: 'POST',
    body: JSON.stringify(coupon),
  })
  return result.coupon
}

export async function updateCoupon(id: string, update: CouponUpdate): Promise<Coupon> {
  const result = await request<{ coupon: Coupon }>(`${couponsUrl}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(update),
  })
  return result.coupon
}

export async function deleteCoupon(id: string): Promise<void> {
  await request<{ deleted: boolean }>(`${couponsUrl}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export async function getCouponGroups(): Promise<CouponGroup[]> {
  const result = await request<{ groups: CouponGroup[] }>(couponGroupsUrl)
  return result.groups
}

export async function createCouponGroup(group: NewCouponGroup): Promise<CouponGroup> {
  const result = await request<{ group: CouponGroup }>(couponGroupsUrl, {
    method: 'POST',
    body: JSON.stringify(group),
  })
  return result.group
}

export async function updateCouponGroup(
  id: string,
  update: CouponGroupUpdate,
): Promise<CouponGroup> {
  const result = await request<{ group: CouponGroup }>(
    `${couponGroupsUrl}/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(update),
    },
  )
  return result.group
}

export async function deleteCouponGroup(id: string): Promise<void> {
  await request<{ deleted: boolean }>(
    `${couponGroupsUrl}/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  )
}

export async function getCouponTransactions(): Promise<CouponTransaction[]> {
  const result = await request<{ transactions: CouponTransaction[] }>(couponTransactionsUrl)
  return result.transactions
}

export async function createCouponTransaction(
  transaction: NewCouponTransaction,
): Promise<CouponTransaction> {
  const result = await request<{ transaction: CouponTransaction }>(couponTransactionsUrl, {
    method: 'POST',
    body: JSON.stringify(transaction),
  })
  return result.transaction
}

export async function cancelCouponTransaction(
  transactionId: string,
): Promise<CouponTransaction> {
  const result = await request<{ transaction: CouponTransaction }>(
    `${couponTransactionsUrl}/${encodeURIComponent(transactionId)}/cancel`,
    { method: 'POST' },
  )
  return result.transaction
}

export function getCouponEventsUrl(): string {
  return `${couponsUrl}/events`
}
