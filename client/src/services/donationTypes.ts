import { apiBaseUrl } from '@/services/deities'
import type { DonationType, DonationTypeDetails } from '@/types/donationType'

const donationTypesUrl = `${apiBaseUrl}/donation-types`

export class DonationTypeApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DonationTypeApiError'
  }
}

function isDonationType(value: unknown): value is DonationType {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    typeof record.donationType === 'string' &&
    typeof record.amount === 'number' &&
    typeof record.isCorpusFund === 'boolean' &&
    typeof record.ledgerName === 'string' &&
    typeof record.linkWithInventory === 'boolean' &&
    typeof record.createdAt === 'string' &&
    typeof record.updatedAt === 'string'
  )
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
      throw new DonationTypeApiError('Donation Type service returned an invalid response.')
    }
  }

  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof payload.error === 'string'
        ? payload.error
        : `Donation Type service request failed (${response.status}).`
    throw new DonationTypeApiError(message)
  }

  return payload as T
}

export async function getDonationTypes(): Promise<DonationType[]> {
  const result = await request<{ donationTypes: unknown }>(donationTypesUrl)
  if (!Array.isArray(result.donationTypes) || !result.donationTypes.every(isDonationType)) {
    throw new DonationTypeApiError('Donation Type service returned invalid records.')
  }
  return result.donationTypes
}

export async function createDonationType(input: DonationTypeDetails): Promise<DonationType> {
  const result = await request<{ donationType: unknown }>(donationTypesUrl, {
    method: 'POST',
    body: JSON.stringify(input),
  })
  if (!isDonationType(result.donationType)) {
    throw new DonationTypeApiError('Donation Type service returned an invalid record.')
  }
  return result.donationType
}

export async function updateDonationType(
  id: string,
  update: DonationTypeDetails,
): Promise<DonationType> {
  const result = await request<{ donationType: unknown }>(
    `${donationTypesUrl}/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(update),
    },
  )
  if (!isDonationType(result.donationType)) {
    throw new DonationTypeApiError('Donation Type service returned an invalid record.')
  }
  return result.donationType
}

export async function deleteDonationType(id: string): Promise<void> {
  await request<{ deleted: boolean }>(
    `${donationTypesUrl}/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  )
}

