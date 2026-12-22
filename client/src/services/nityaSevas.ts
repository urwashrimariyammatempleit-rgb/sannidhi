import { apiBaseUrl } from '@/services/deities'
import type { NityaSeva, NityaSevaUpdate, NewNityaSeva } from '@/types/nityaSeva'

const nityaSevasUrl = `${apiBaseUrl}/nitya-sevas`

export class NityaSevaApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NityaSevaApiError'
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
      throw new NityaSevaApiError('The Nitya Seva service returned an invalid response.')
    }
  }

  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof payload.error === 'string'
        ? payload.error
        : `Nitya Seva service request failed (${response.status}).`
    throw new NityaSevaApiError(message)
  }

  return payload as T
}

export async function getNityaSevas(): Promise<NityaSeva[]> {
  const result = await request<{ nityaSevas: NityaSeva[] }>(nityaSevasUrl)
  return result.nityaSevas
}

export async function createNityaSeva(input: NewNityaSeva): Promise<NityaSeva> {
  const result = await request<{ nityaSeva: NityaSeva }>(nityaSevasUrl, {
    method: 'POST',
    body: JSON.stringify(input),
  })
  return result.nityaSeva
}

export async function updateNityaSeva(
  id: string,
  update: NityaSevaUpdate,
): Promise<NityaSeva> {
  const result = await request<{ nityaSeva: NityaSeva }>(
    `${nityaSevasUrl}/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(update),
    },
  )
  return result.nityaSeva
}

export async function deleteNityaSeva(id: string): Promise<void> {
  await request<{ deleted: boolean }>(`${nityaSevasUrl}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export async function resetNityaSevaToken(id: string): Promise<void> {
  await request<{ reset: boolean }>(
    `${nityaSevasUrl}/${encodeURIComponent(id)}/reset-token`,
    { method: 'POST' },
  )
}
