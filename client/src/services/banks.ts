import type { Bank, BankUpdate, NewBank } from '@/types/bank'

const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api').replace(
  /\/$/,
  '',
)
const banksUrl = `${apiBaseUrl}/banks`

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
    if (response.ok) throw new Error('The bank service returned an invalid response.')
  }

  if (!response.ok) {
    throw new Error(
      typeof payload === 'object' &&
        payload !== null &&
        'error' in payload &&
        typeof payload.error === 'string'
        ? payload.error
        : `Bank service request failed (${response.status}).`,
    )
  }
  return payload as T
}

export async function getBanks(activeOnly = false): Promise<Bank[]> {
  const result = await request<{ banks: Bank[] }>(`${banksUrl}${activeOnly ? '/active' : ''}`)
  return result.banks
}

export async function createBank(bank: NewBank): Promise<Bank> {
  const result = await request<{ bank: Bank }>(banksUrl, {
    method: 'POST',
    body: JSON.stringify(bank),
  })
  return result.bank
}

export async function updateBank(id: string, update: BankUpdate): Promise<Bank> {
  const result = await request<{ bank: Bank }>(`${banksUrl}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(update),
  })
  return result.bank
}

export async function deleteBank(id: string): Promise<void> {
  await request<{ deleted: boolean }>(`${banksUrl}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}
