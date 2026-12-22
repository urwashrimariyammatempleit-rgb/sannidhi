import { readNityaSevaBookings } from './nityaSevaBookingRepository.js'

export async function isNityaSevaInBooking(nityaSevaId: string): Promise<boolean> {
  const bookings = await readNityaSevaBookings()
  return bookings.some((booking) =>
    booking.items.some((item) => item.nityaSevaId === nityaSevaId),
  )
}

export async function isDeityUsedByNityaSevaBooking(deityId: string): Promise<boolean> {
  const bookings = await readNityaSevaBookings()
  return bookings.some((booking) =>
    booking.items.some((item) => item.deityId === deityId),
  )
}
