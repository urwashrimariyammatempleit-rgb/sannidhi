import type { Request, Response } from 'express'
import {
  createShashwathaSevaBooking,
  getShashwathaSevaBookingById,
  listShashwathaSevaBookingsForSevedar,
  listShashwathaSevaBookings,
  ShashwathaSevaBookingNotFoundError,
} from '../services/shashwathaSevaBookingRepository.js'
import { getSevedarById, SevedarNotFoundError } from '../services/sevedarRepository.js'
import { parseShashwathaSevaBooking } from '../validators/shashwathaSevaBookingValidator.js'
import { getSessionUser } from '../middleware/auth.js'
import {
  invalidPaginationMessage,
  parsePagination,
  respondWithPagination,
} from '../utils/pagination.js'

export async function getShashwathaSevaBookingHistory(
  request: Request,
  response: Response,
) {
  const pagination = parsePagination(request.query)
  if (pagination === null) {
    response.status(400).json({ error: invalidPaginationMessage })
    return
  }
  const sevedarId =
    typeof request.query.sevedarId === 'string' ? request.query.sevedarId : ''
  if (!sevedarId) {
    respondWithPagination(response, 'bookings', await listShashwathaSevaBookings(), pagination)
    return
  }
  if (!(await getSevedarById(sevedarId))) throw new SevedarNotFoundError()

  respondWithPagination(response, 'bookings', await listShashwathaSevaBookingsForSevedar(sevedarId), pagination)
}

export async function getShashwathaSevaBooking(
  request: Request<{ id: string }>,
  response: Response,
) {
  const booking = await getShashwathaSevaBookingById(request.params.id)
  if (!booking) throw new ShashwathaSevaBookingNotFoundError()
  response.json({ booking })
}

export async function createShashwathaSevaBookingHandler(
  request: Request,
  response: Response,
) {
  const result = await createShashwathaSevaBooking(
    parseShashwathaSevaBooking(request.body),
    getSessionUser(response).id,
  )
  response.status(result.created ? 201 : 200).json({
    booking: result.booking,
    created: result.created,
  })
}
