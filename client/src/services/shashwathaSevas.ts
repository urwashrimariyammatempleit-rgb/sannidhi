import { apiBaseUrl } from '@/services/deities'
import type {
  NewShashwathaSeva,
  ShashwathaSeva,
  ShashwathaSevaUpdate,
} from '@/types/shashwathaSeva'

const shashwathaSevasUrl = `${apiBaseUrl}/shashwatha-sevas`

export class ShashwathaSevaApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ShashwathaSevaApiError'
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
      throw new ShashwathaSevaApiError(
        'The Shashwatha Seva service returned an invalid response.',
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
        : `Shashwatha Seva service request failed (${response.status}).`
    throw new ShashwathaSevaApiError(message)
  }

  return payload as T
}

export async function getShashwathaSevas(): Promise<ShashwathaSeva[]> {
  const result = await request<{ shashwathaSevas: ShashwathaSeva[] }>(
    shashwathaSevasUrl,
  )
  return result.shashwathaSevas
}

export async function createShashwathaSeva(
  input: NewShashwathaSeva,
): Promise<ShashwathaSeva> {
  const result = await request<{ shashwathaSeva: ShashwathaSeva }>(
    shashwathaSevasUrl,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  )
  return result.shashwathaSeva
}

export async function updateShashwathaSeva(
  id: string,
  update: ShashwathaSevaUpdate,
): Promise<ShashwathaSeva> {
  const result = await request<{ shashwathaSeva: ShashwathaSeva }>(
    `${shashwathaSevasUrl}/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(update),
    },
  )
  return result.shashwathaSeva
}

export async function deleteShashwathaSeva(id: string): Promise<void> {
  await request<{ deleted: boolean }>(
    `${shashwathaSevasUrl}/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  )
}
