import { apiBaseUrl } from '@/services/deities'
import type {
  NewShashwathaSevaBooking,
  ShashwathaSevaBooking,
} from '@/types/shashwathaSevaBooking'

const bookingsUrl = `${apiBaseUrl}/shashwatha-seva-bookings`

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
      throw new Error('The Shashwatha Seva service returned an invalid response.')
    }
  }

  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof payload.error === 'string'
        ? payload.error
        : `Shashwatha Seva request failed (${response.status}).`
    throw new Error(message)
  }

  return payload as T
}

export async function getShashwathaSevaBookingHistory(
  sevedarId: string,
): Promise<ShashwathaSevaBooking[]> {
  const result = await request<{ bookings: ShashwathaSevaBooking[] }>(
    `${bookingsUrl}?sevedarId=${encodeURIComponent(sevedarId)}`,
  )
  return result.bookings
}

export async function getShashwathaSevaBookingsForReport(): Promise<ShashwathaSevaBooking[]> {
  const result = await request<{ bookings: ShashwathaSevaBooking[] }>(bookingsUrl)
  return result.bookings
}

export async function createShashwathaSevaBooking(
  input: NewShashwathaSevaBooking,
): Promise<{ booking: ShashwathaSevaBooking; created: boolean }> {
  return request<{ booking: ShashwathaSevaBooking; created: boolean }>(
    bookingsUrl,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  )
}
