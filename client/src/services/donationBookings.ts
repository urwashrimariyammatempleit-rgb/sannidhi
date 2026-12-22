import { apiBaseUrl } from '@/services/deities'
import type {
  DonationBooking,
  NewDonationBooking,
} from '@/types/donationBooking'

const donationBookingsUrl = `${apiBaseUrl}/donation-bookings`

export class DonationBookingApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DonationBookingApiError'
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
      throw new DonationBookingApiError(
        'Donation Booking service returned an invalid response.',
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
        : `Donation Booking service request failed (${response.status}).`
    throw new DonationBookingApiError(message)
  }

  return payload as T
}

export async function getDonationBookings(): Promise<DonationBooking[]> {
  const result = await request<{ bookings: DonationBooking[] }>(donationBookingsUrl)
  return result.bookings
}

export async function getDonationBooking(id: string): Promise<DonationBooking> {
  const result = await request<{ booking: DonationBooking }>(
    `${donationBookingsUrl}/${encodeURIComponent(id)}`,
  )
  return result.booking
}

export async function createDonationBooking(
  input: NewDonationBooking,
): Promise<{ booking: DonationBooking; created: boolean }> {
  return request<{ booking: DonationBooking; created: boolean }>(
    donationBookingsUrl,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  )
}
