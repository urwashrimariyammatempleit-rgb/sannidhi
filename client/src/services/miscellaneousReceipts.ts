import { apiBaseUrl } from '@/services/deities'
import type {
  MiscellaneousReceipt,
  NewMiscellaneousReceipt,
} from '@/types/miscellaneousReceipt'

const receiptsUrl = `${apiBaseUrl}/miscellaneous-receipts`

export class MiscellaneousReceiptApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MiscellaneousReceiptApiError'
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
      throw new MiscellaneousReceiptApiError(
        'Miscellaneous Receipt service returned an invalid response.',
      )
    }
  }

  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof payload.error === 'string'
        ? payload.error
        : `Miscellaneous Receipt service request failed (${response.status}).`
    throw new MiscellaneousReceiptApiError(message)
  }

  return payload as T
}

export async function getMiscellaneousReceipts(): Promise<MiscellaneousReceipt[]> {
  return (await request<{ receipts: MiscellaneousReceipt[] }>(receiptsUrl)).receipts
}

export function createMiscellaneousReceipt(
  input: NewMiscellaneousReceipt,
): Promise<{ receipt: MiscellaneousReceipt; created: boolean }> {
  return request(receiptsUrl, { method: 'POST', body: JSON.stringify(input) })
}
