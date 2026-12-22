import type { Deity, DeityUpdate, NewDeity } from '@/types/deity'

export const apiBaseUrl = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api'
).replace(/\/$/, '')
const deitiesUrl = `${apiBaseUrl}/deities`

export class DeityApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DeityApiError'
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
      throw new DeityApiError('The deity service returned an invalid response.')
    }
  }

  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof payload.error === 'string'
        ? payload.error
        : `Deity service request failed (${response.status}).`
    throw new DeityApiError(message)
  }

  return payload as T
}

export async function getDeities(): Promise<Deity[]> {
  const result = await request<{ deities: Deity[] }>(deitiesUrl)
  return result.deities
}

export async function createDeity(deity: NewDeity): Promise<Deity> {
  const result = await request<{ deity: Deity }>(deitiesUrl, {
    method: 'POST',
    body: JSON.stringify(deity),
  })
  return result.deity
}

export async function updateDeity(id: string, update: DeityUpdate): Promise<Deity> {
  const result = await request<{ deity: Deity }>(`${deitiesUrl}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(update),
  })
  return result.deity
}

export async function deleteDeity(id: string): Promise<void> {
  await request<{ deleted: boolean }>(`${deitiesUrl}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}
