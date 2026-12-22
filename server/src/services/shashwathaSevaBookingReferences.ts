import { readShashwathaSevaBookings } from './shashwathaSevaBookingRepository.js'

export async function isShashwathaSevaUsedInBooking(
  shashwathaSevaId: string,
): Promise<boolean> {
  const bookings = await readShashwathaSevaBookings()
  return bookings.some((booking) =>
    booking.items.some((item) => item.shashwathaSevaId === shashwathaSevaId),
  )
}
