import { apiBaseUrl } from '@/services/deities'
import type { NewSevedar, Sevedar } from '@/types/nityaSevaBooking'

const sevedarsUrl = `${apiBaseUrl}/sevedars`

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
    throw new Error('Member service returned an invalid response.')
  }

  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof payload.error === 'string'
        ? payload.error
        : `Member service request failed (${response.status}).`
    throw new Error(message)
  }

  return payload as T
}

export async function getMembers(): Promise<Sevedar[]> {
  const result = await request<{ sevedars: Sevedar[] }>(sevedarsUrl)
  if (!Array.isArray(result.sevedars)) throw new Error('Member service returned invalid records.')
  return result.sevedars
}

export async function createMember(input: NewSevedar): Promise<Sevedar> {
  const result = await request<{ sevedar: Sevedar }>(sevedarsUrl, {
    method: 'POST',
    body: JSON.stringify(input),
  })
  return result.sevedar
}

export async function updateMember(id: string, input: NewSevedar): Promise<Sevedar> {
  const result = await request<{ sevedar: Sevedar }>(
    `${sevedarsUrl}/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  )
  return result.sevedar
}

export async function deleteMember(id: string): Promise<void> {
  await request<{ deleted: boolean }>(`${sevedarsUrl}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}
