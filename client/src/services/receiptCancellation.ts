import { apiBaseUrl } from '@/services/deities'

export async function cancelReceipt(
  module: 'nitya' | 'shashwatha' | 'donation' | 'miscellaneous' | 'coupons' | 'sales' | 'hall',
  receiptId: string,
  reason: string,
): Promise<Record<string, unknown>> {
  const response = await fetch(
    `${apiBaseUrl}/receipt-cancellations/${encodeURIComponent(module)}/${encodeURIComponent(receiptId)}`,
    {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    },
  )
  const payload = await response.json().catch(() => null) as Record<string, unknown> | null
  if (!response.ok) {
    throw new Error(payload && typeof payload.error === 'string'
      ? payload.error
      : 'Unable to cancel the receipt.')
  }
  return (payload?.receipt as Record<string, unknown>) ?? {}
}
