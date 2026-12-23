import type { Request, Response } from 'express'
import {
  createNityaSevaBooking,
  getNityaSevaBookingById,
  getNityaSevaBookingPaymentSummary,
  listNityaSevaBookings,
  listNityaSevaBookingsForSevedar,
  NityaSevaBookingNotFoundError,
} from '../services/nityaSevaBookingRepository.js'
import { getSevedarById, SevedarNotFoundError } from '../services/sevedarRepository.js'
import { parseNityaSevaBooking } from '../validators/nityaSevaBookingValidator.js'
import { getSessionUser } from '../middleware/auth.js'
import {
  invalidPaginationMessage,
  parsePagination,
  respondWithPagination,
} from '../utils/pagination.js'

export async function getNityaSevaBookingHistory(request: Request, response: Response) {
  const pagination = parsePagination(request.query)
  if (pagination === null) {
    response.status(400).json({ error: invalidPaginationMessage })
    return
  }
  const sevedarId = typeof request.query.sevedarId === 'string' ? request.query.sevedarId : ''
  if (!sevedarId) {
    response.status(400).json({ error: 'A Sevedar ID is required to load booking history.' })
    return
  }
  if (!(await getSevedarById(sevedarId))) throw new SevedarNotFoundError()

  respondWithPagination(response, 'bookings', await listNityaSevaBookingsForSevedar(sevedarId), pagination)
}

export async function getNityaSevaBookingsReport(request: Request, response: Response) {
  const pagination = parsePagination(request.query)
  if (pagination === null) {
    response.status(400).json({ error: invalidPaginationMessage })
    return
  }
  respondWithPagination(response, 'bookings', await listNityaSevaBookings(), pagination)
}

function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function parseOptionalFilterId(value: unknown): string | undefined | null {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.length > 100) return null
  return value === '' || value === 'all' ? undefined : value
}

function parseReportSearch(value: unknown): string | null {
  if (value === undefined) return ''
  if (typeof value !== 'string' || value.length > 200) return null
  return value
}

export async function getNityaSevaBookingsReportSummary(
  request: Request,
  response: Response,
) {
  const { fromDate, toDate } = request.query
  const deityId = parseOptionalFilterId(request.query.deityId)
  const nityaSevaId = parseOptionalFilterId(request.query.nityaSevaId)
  const search = parseReportSearch(request.query.search)
  if (
    !isDateKey(fromDate) ||
    !isDateKey(toDate) ||
    fromDate > toDate ||
    deityId === null ||
    nityaSevaId === null ||
    search === null
  ) {
    response.status(400).json({ error: 'Valid report dates and master filters are required.' })
    return
  }

  const summary = await getNityaSevaBookingPaymentSummary({
    fromDate,
    toDate,
    deityId,
    nityaSevaId,
    search,
  })
  response.json({ summary })
}

export async function getNityaSevaBooking(
  request: Request<{ id: string }>,
  response: Response,
) {
  const booking = await getNityaSevaBookingById(request.params.id)
  if (!booking) throw new NityaSevaBookingNotFoundError()
  response.json({ booking })
}

export async function createNityaSevaBookingHandler(request: Request, response: Response) {
  const result = await createNityaSevaBooking(
    parseNityaSevaBooking(request.body),
    getSessionUser(response).id,
  )
  response.status(result.created ? 201 : 200).json({
    booking: result.booking,
    created: result.created,
  })
}
