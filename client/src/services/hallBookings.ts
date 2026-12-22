import { apiBaseUrl } from '@/services/deities'
import type { HallBooking, HallBookingPaymentMode } from '@/types/hallBooking'

const endpoint = `${apiBaseUrl}/hall-bookings`

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: 'no-store',
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  })
  const payload = await response.json().catch(() => null) as Record<string, unknown> | null
  if (!response.ok) {
    throw new Error(payload && typeof payload.error === 'string'
      ? payload.error
      : `Request failed (${response.status}).`)
  }
  return payload as T
}

export async function getHallBookedDates(fromDate: string, toDate: string): Promise<Record<string, string[]>> {
  const params = new URLSearchParams({ fromDate, toDate })
  return (await request<{ bookedDates: Record<string, string[]> }>(
    `${endpoint}/booked-dates?${params.toString()}`,
  )).bookedDates
}

export async function getHallBookings(): Promise<HallBooking[]> {
  return (await request<{ bookings: HallBooking[] }>(endpoint)).bookings
}

export async function createHallBooking(input: {
  idempotencyKey: string
  bookingDate: string
  eventName: string
  firstName: string
  lastName: string
  mobileNumber: string
  city: string
  pincode: string
  address: string
  comments: string
  hallIds: string[]
  paymentMode: HallBookingPaymentMode
  bankId?: string
  transactionReference?: string
  chequeNumber?: string
  chequeDate?: string
  amountPaidRupees: number
}): Promise<{ booking: HallBooking; created: boolean }> {
  return request<{ booking: HallBooking; created: boolean }>(endpoint, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}
