import type { Request, Response } from 'express'
import { getSessionUser } from '../middleware/auth.js'
import {
  invalidPaginationMessage,
  parsePagination,
  respondWithPagination,
} from '../utils/pagination.js'
import {
  createHallBooking,
  getHallBookedDates,
  listHallBookings,
} from '../services/hallBookingRepository.js'

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export async function getHallBookings(request: Request, response: Response) {
  const pagination = parsePagination(request.query)
  if (pagination === null) {
    response.status(400).json({ error: invalidPaginationMessage })
    return
  }
  respondWithPagination(response, 'bookings', await listHallBookings(), pagination)
}

export async function getBookedDates(request: Request, response: Response) {
  const fromDate = text(request.query.fromDate)
  const toDate = text(request.query.toDate)
  response.json({ bookedDates: await getHallBookedDates(fromDate, toDate) })
}

export async function postHallBooking(request: Request, response: Response) {
  const body = request.body as Record<string, unknown>
  const result = await createHallBooking({
    idempotencyKey: text(body.idempotencyKey),
    bookingDate: text(body.bookingDate),
    eventName: text(body.eventName),
    firstName: text(body.firstName),
    lastName: text(body.lastName),
    mobileNumber: text(body.mobileNumber),
    city: text(body.city),
    pincode: text(body.pincode),
    address: text(body.address),
    comments: text(body.comments),
    hallIds: Array.isArray(body.hallIds)
      ? body.hallIds.filter((id): id is string => typeof id === 'string')
      : [],
    paymentMode: body.paymentMode as 'CASH' | 'CHEQUE' | 'ONLINE' | 'POS' | 'ADVANCE_BOOKING' | 'PARTIAL_PAYMENT',
    bankId: text(body.bankId) || undefined,
    transactionReference: text(body.transactionReference) || undefined,
    chequeNumber: text(body.chequeNumber) || undefined,
    chequeDate: text(body.chequeDate) || undefined,
    amountPaidRupees: Number(body.amountPaidRupees),
  }, getSessionUser(response).id)
  response.status(result.created ? 201 : 200).json({ booking: result.booking, created: result.created })
}
