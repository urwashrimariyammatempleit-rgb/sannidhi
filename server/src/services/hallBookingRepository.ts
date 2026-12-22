import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { HallBooking, HallBookingLine, HallBookingPaymentStatus, NewHallBooking } from '../models/hallBooking.js'
import { listHalls, listHallCharges } from './hallSettingsRepository.js'
import { serializeMasterWrite } from './masterWriteQueue.js'
import { resolvePaymentBank } from './paymentBank.js'
import { issueReceiptNumber } from './receiptNumberRepository.js'

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const bookingsPath = resolve(repositoryDirectory, '../../data/hall-bookings.json')

export class HallBookingValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HallBookingValidationError'
  }
}

export class HallBookingConflictError extends Error {
  constructor(message = 'The booking could not be saved because a selected hall is already booked for this date.') {
    super(message)
    this.name = 'HallBookingConflictError'
  }
}

function isBooking(value: unknown): value is HallBooking {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return typeof record.id === 'string' &&
    typeof record.receiptNumber === 'string' &&
    typeof record.bookingDate === 'string' &&
    typeof record.eventName === 'string' &&
    typeof record.firstName === 'string' &&
    typeof record.lastName === 'string' &&
    typeof record.mobileNumber === 'string' &&
    typeof record.city === 'string' &&
    typeof record.pincode === 'string' &&
    typeof record.address === 'string' &&
    typeof record.comments === 'string' &&
    Array.isArray(record.lines) &&
    typeof record.totalAmountRupees === 'number' &&
    typeof record.amountPaidRupees === 'number' &&
    typeof record.createdAt === 'string'
}

async function readBookings(): Promise<Array<HallBooking & { idempotencyKey: string; requestFingerprint: string }>> {
  let contents: string
  try {
    contents = await readFile(bookingsPath, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }
  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed) || !parsed.every(isBooking)) {
    throw new Error('The local Hall bookings data file has an invalid format.')
  }
  return parsed as Array<HallBooking & { idempotencyKey: string; requestFingerprint: string }>
}

async function writeBookings(records: Array<HallBooking & { idempotencyKey: string; requestFingerprint: string }>): Promise<void> {
  await mkdir(dirname(bookingsPath), { recursive: true })
  const temporaryPath = `${bookingsPath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(records, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  })
  await rename(temporaryPath, bookingsPath)
}

function dateKey(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : ''
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100
}

function fingerprint(input: NewHallBooking): string {
  return createHash('sha256').update(JSON.stringify({
    bookingDate: input.bookingDate,
    eventName: input.eventName,
    firstName: input.firstName,
    lastName: input.lastName,
    mobileNumber: input.mobileNumber,
    city: input.city,
    pincode: input.pincode,
    address: input.address,
    comments: input.comments,
    hallIds: [...input.hallIds].sort(),
    paymentMode: input.paymentMode,
    bankId: input.bankId ?? null,
    transactionReference: input.transactionReference ?? null,
    chequeNumber: input.chequeNumber ?? null,
    chequeDate: input.chequeDate ?? null,
    amountPaidRupees: input.amountPaidRupees,
  })).digest('hex')
}

export async function listHallBookings(): Promise<HallBooking[]> {
  const bookings = await readBookings()
  return bookings
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .map(({ idempotencyKey: _key, requestFingerprint: _fingerprint, ...booking }) => booking)
}

export async function getHallBookedDates(fromDate: string, toDate: string): Promise<Record<string, string[]>> {
  const bookings = await readBookings()
  const result: Record<string, string[]> = {}
  bookings
    .filter((booking) => booking.bookingDate >= fromDate && booking.bookingDate <= toDate)
    .forEach((booking) => {
      result[booking.bookingDate] = [
        ...new Set([...(result[booking.bookingDate] ?? []), ...booking.lines.map((line) => line.hallId)]),
      ]
    })
  return result
}

export function createHallBooking(
  input: NewHallBooking,
  createdByUserId?: string,
): Promise<{ booking: HallBooking; created: boolean }> {
  return serializeMasterWrite(async () => {
    const bookingDate = dateKey(input.bookingDate)
    if (!bookingDate) throw new HallBookingValidationError('A valid booking date is required.')
    if (!input.idempotencyKey.trim()) {
      throw new HallBookingValidationError('A booking idempotency key is required.')
    }
    const validModes = ['CASH', 'CHEQUE', 'ONLINE', 'POS', 'ADVANCE_BOOKING', 'PARTIAL_PAYMENT']
    if (!validModes.includes(input.paymentMode)) {
      throw new HallBookingValidationError('A valid payment mode is required.')
    }
    if (!input.eventName.trim() || !input.firstName.trim() || !input.lastName.trim()) {
      throw new HallBookingValidationError('Event name, first name and last name are required.')
    }
    if (!input.mobileNumber.trim() || !/^\d{10}$/.test(input.mobileNumber.trim())) {
      throw new HallBookingValidationError('A valid 10-digit mobile number is required.')
    }
    if (!input.city.trim() || !input.address.trim()) {
      throw new HallBookingValidationError('City and address are required.')
    }
    if (!input.hallIds.length) throw new HallBookingValidationError('Select at least one hall.')

    const bookings = await readBookings()
    const requestFingerprint = fingerprint(input)
    const existing = bookings.find((booking) => (booking as HallBooking & { idempotencyKey?: string }).idempotencyKey === input.idempotencyKey)
    if (existing) {
      if (existing.requestFingerprint !== requestFingerprint) {
        throw new HallBookingConflictError('This booking request key was already used for different details.')
      }
      const { idempotencyKey: _key, requestFingerprint: _fingerprint, ...booking } = existing
      return { booking, created: false }
    }

    const paymentBank = await resolvePaymentBank(
      input.bankId,
      (message) => new HallBookingValidationError(message),
    )
    const halls = await listHalls()
    const charges = await listHallCharges()
    const uniqueHallIds = [...new Set(input.hallIds)]
    const unavailable = bookings.filter((booking) =>
      booking.bookingDate === bookingDate,
    ).flatMap((booking) => booking.lines.map((line) => line.hallId))

    const conflictingHallIds = uniqueHallIds.filter((hallId) => unavailable.includes(hallId))
    if (conflictingHallIds.length) {
      throw new HallBookingConflictError()
    }

    const lines: HallBookingLine[] = []
    for (const hallId of uniqueHallIds) {
      const hall = halls.find((record) => record.id === hallId)
      if (!hall) throw new HallBookingValidationError('A selected hall no longer exists.')
      const hallCharges = charges.filter((charge) => charge.hallId === hallId)
      if (!hallCharges.length) {
        throw new HallBookingValidationError(`No booking charges are configured for ${hall.name}.`)
      }
      for (const charge of hallCharges) {
        const base = roundMoney(charge.amountRupees)
        const cgst = roundMoney(base * (charge.cgstPercent ?? 0) / 100)
        const sgst = roundMoney(base * (charge.sgstPercent ?? 0) / 100)
        lines.push({
          hallId: hall.id,
          hallName: hall.name,
          floorId: hall.floorId,
          floorName: hall.floorName,
          chargeId: charge.id,
          chargeName: charge.chargeName,
          baseAmountRupees: base,
          cgstPercent: charge.cgstPercent ?? 0,
          cgstAmountRupees: cgst,
          sgstPercent: charge.sgstPercent ?? 0,
          sgstAmountRupees: sgst,
          lineTotalRupees: roundMoney(base + cgst + sgst),
        })
      }
    }

    const rentAmountRupees = roundMoney(lines.reduce((sum, line) => sum + line.baseAmountRupees, 0))
    const cgstAmountRupees = roundMoney(lines.reduce((sum, line) => sum + line.cgstAmountRupees, 0))
    const sgstAmountRupees = roundMoney(lines.reduce((sum, line) => sum + line.sgstAmountRupees, 0))
    const totalAmountRupees = roundMoney(rentAmountRupees + cgstAmountRupees + sgstAmountRupees)
    const amountPaidRupees = roundMoney(Number(input.amountPaidRupees))
    if (!Number.isFinite(amountPaidRupees) || amountPaidRupees < 0 || amountPaidRupees > totalAmountRupees) {
      throw new HallBookingValidationError('Amount paid cannot be negative or greater than the total payment.')
    }
    const balanceAmountRupees = roundMoney(totalAmountRupees - amountPaidRupees)
    const paymentStatus: HallBookingPaymentStatus =
      balanceAmountRupees === 0 ? 'PAID' : amountPaidRupees > 0 ? 'PARTIAL' : 'UNPAID'
    const now = new Date()
    const receiptNumber = await issueReceiptNumber('HB', now)

    const booking: HallBooking & { idempotencyKey: string; requestFingerprint: string } = {
      id: randomUUID(),
      receiptNumber,
      bookingDate,
      eventName: input.eventName.trim(),
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      mobileNumber: input.mobileNumber.trim(),
      city: input.city.trim(),
      pincode: input.pincode.trim(),
      address: input.address.trim(),
      comments: input.comments.trim(),
      lines,
      rentAmountRupees,
      cgstAmountRupees,
      sgstAmountRupees,
      totalAmountRupees,
      paymentMode: input.paymentMode,
      ...paymentBank,
      ...(input.transactionReference ? { transactionReference: input.transactionReference } : {}),
      ...(input.chequeNumber ? { chequeNumber: input.chequeNumber } : {}),
      ...(input.chequeDate ? { chequeDate: input.chequeDate } : {}),
      amountPaidRupees,
      balanceAmountRupees,
      paymentStatus,
      ...(createdByUserId ? { createdByUserId } : {}),
      createdAt: now.toISOString(),
      idempotencyKey: input.idempotencyKey,
      requestFingerprint,
    }
    await writeBookings([...bookings, booking])
    const { idempotencyKey: _key, requestFingerprint: _fingerprint, ...publicBooking } = booking
    return { booking: publicBooking, created: true }
  })
}
