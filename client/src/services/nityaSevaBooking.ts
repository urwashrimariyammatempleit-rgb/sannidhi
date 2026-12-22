import { apiBaseUrl } from '@/services/deities'
import type {
  NewNityaSevaBooking,
  NewSevedar,
  NityaSevaBooking,
  Sevedar,
} from '@/types/nityaSevaBooking'

const sevedarsUrl = `${apiBaseUrl}/sevedars`
const bookingsUrl = `${apiBaseUrl}/nitya-seva-bookings`

export type NityaSevaBookingPaymentSummary = {
  cash: number
  upi: number
  cheque: number
  other: number
  total: number
}

export class NityaSevaBookingApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NityaSevaBookingApiError'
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
      throw new NityaSevaBookingApiError('The booking service returned an invalid response.')
    }
  }

  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof payload.error === 'string'
        ? payload.error
        : `Booking service request failed (${response.status}).`
    throw new NityaSevaBookingApiError(message)
  }

  return payload as T
}

export async function searchSevedars(search: string): Promise<Sevedar[]> {
  const result = await request<{ sevedars: Sevedar[] }>(
    `${sevedarsUrl}?search=${encodeURIComponent(search)}`,
  )
  return result.sevedars
}

export async function createSevedar(input: NewSevedar): Promise<Sevedar> {
  const result = await request<{ sevedar: Sevedar }>(sevedarsUrl, {
    method: 'POST',
    body: JSON.stringify(input),
  })
  return result.sevedar
}

export async function getSevedarBookingHistory(
  sevedarId: string,
): Promise<NityaSevaBooking[]> {
  const result = await request<{ bookings: NityaSevaBooking[] }>(
    `${bookingsUrl}?sevedarId=${encodeURIComponent(sevedarId)}`,
  )
  return result.bookings
}

export async function getNityaSevaBookingsForReport(): Promise<NityaSevaBooking[]> {
  const result = await request<{ bookings: NityaSevaBooking[] }>(`${bookingsUrl}/report`)
  return result.bookings
}

export async function getNityaSevaBookingReportSummary(filters: {
  fromDate: string
  toDate: string
  deityId: string
  nityaSevaId: string
  search: string
}): Promise<NityaSevaBookingPaymentSummary> {
  const params = new URLSearchParams(filters)
  const result = await request<{ summary: NityaSevaBookingPaymentSummary }>(
    `${bookingsUrl}/report/summary?${params.toString()}`,
  )
  return result.summary
}

export async function getNityaSevaBooking(id: string): Promise<NityaSevaBooking> {
  const result = await request<{ booking: NityaSevaBooking }>(
    `${bookingsUrl}/${encodeURIComponent(id)}`,
  )
  return result.booking
}

export async function createNityaSevaBooking(
  input: NewNityaSevaBooking,
): Promise<{ booking: NityaSevaBooking; created: boolean }> {
  return request<{ booking: NityaSevaBooking; created: boolean }>(bookingsUrl, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}
