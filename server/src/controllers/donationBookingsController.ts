import type { Request, Response } from 'express'
import {
  createDonationBooking,
  DonationBookingNotFoundError,
  getDonationBookingById,
  listDonationBookings,
} from '../services/donationBookingRepository.js'
import { parseDonationBooking } from '../validators/donationBookingValidator.js'
import { getSessionUser } from '../middleware/auth.js'
import {
  invalidPaginationMessage,
  parsePagination,
  respondWithPagination,
} from '../utils/pagination.js'

export async function getDonationBookings(request: Request, response: Response) {
  const pagination = parsePagination(request.query)
  if (pagination === null) {
    response.status(400).json({ error: invalidPaginationMessage })
    return
  }
  respondWithPagination(response, 'bookings', await listDonationBookings(), pagination)
}

export async function getDonationBooking(
  request: Request<{ id: string }>,
  response: Response,
) {
  const booking = await getDonationBookingById(request.params.id)
  if (!booking) throw new DonationBookingNotFoundError()
  response.json({ booking })
}

export async function createDonationBookingHandler(
  request: Request,
  response: Response,
) {
  const result = await createDonationBooking(
    parseDonationBooking(request.body),
    getSessionUser(response).id,
  )
  response.status(result.created ? 201 : 200).json({
    booking: result.booking,
    created: result.created,
  })
}
