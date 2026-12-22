import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type {
  ShashwathaSevaBooking,
  ShashwathaSevaBookingItem,
  ShashwathaSevaPayment,
  StoredShashwathaSevaBooking,
} from '../models/shashwathaSevaBooking.js'
import type { SevedarDetails } from '../models/sevedar.js'

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const bookingsFilePath = resolve(
  repositoryDirectory,
  '../../data/shashwatha-seva-bookings.json',
)

function isSevedarDetails(value: unknown): value is SevedarDetails {
  if (typeof value !== 'object' || value === null) return false
  const sevedar = value as Record<string, unknown>
  return (
    typeof sevedar.firstName === 'string' &&
    typeof sevedar.lastName === 'string' &&
    typeof sevedar.primaryMobile === 'string' &&
    typeof sevedar.address === 'string' &&
    typeof sevedar.panCardNumber === 'string' &&
    typeof sevedar.familyCode === 'string'
  )
}

function isBookingItem(value: unknown): value is ShashwathaSevaBookingItem {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  return (
    typeof item.id === 'string' &&
    typeof item.shashwathaSevaId === 'string' &&
    typeof item.deityId === 'string' &&
    typeof item.deityName === 'string' &&
    typeof item.sevaName === 'string' &&
    typeof item.tokenPrefix === 'string' &&
    typeof item.performanceDate === 'string' &&
    typeof item.quantity === 'number' &&
    typeof item.unitAmountRupees === 'number' &&
    typeof item.totalAmountRupees === 'number'
  )
}

function isPayment(value: unknown): value is ShashwathaSevaPayment {
  if (typeof value !== 'object' || value === null) return false
  const payment = value as Record<string, unknown>
  return (
    typeof payment.id === 'string' &&
    ['CASH', 'CHEQUE', 'UPI', 'ADVANCE_BOOKING'].includes(String(payment.mode)) &&
    typeof payment.totalAmountRupees === 'number' &&
    typeof payment.amountReceivedRupees === 'number' &&
    typeof payment.balanceAmountRupees === 'number' &&
    ['UNPAID', 'PARTIAL', 'PAID'].includes(String(payment.status)) &&
    typeof payment.createdAt === 'string'
  )
}

function isStoredBooking(value: unknown): value is StoredShashwathaSevaBooking {
  if (typeof value !== 'object' || value === null) return false
  const booking = value as Record<string, unknown>
  return (
    typeof booking.id === 'string' &&
    typeof booking.receiptNumber === 'string' &&
    typeof booking.createdAt === 'string' &&
    typeof booking.sevedarId === 'string' &&
    isSevedarDetails(booking.sevedar) &&
    typeof booking.sevaInNameOf === 'string' &&
    typeof booking.remarks === 'string' &&
    typeof booking.sendPrasad === 'boolean' &&
    Array.isArray(booking.items) &&
    booking.items.length > 0 &&
    booking.items.every(isBookingItem) &&
    typeof booking.totalAmountRupees === 'number' &&
    isPayment(booking.payment) &&
    typeof booking.idempotencyKey === 'string' &&
    typeof booking.requestFingerprint === 'string'
  )
}

export async function readShashwathaSevaBookings(): Promise<
  StoredShashwathaSevaBooking[]
> {
  let contents: string
  try {
    contents = await readFile(bookingsFilePath, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }

  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed) || !parsed.every(isStoredBooking)) {
    throw new Error('The local Shashwatha Seva bookings data file has an invalid format.')
  }
  return parsed
}

export async function writeShashwathaSevaBookings(
  bookings: StoredShashwathaSevaBooking[],
): Promise<void> {
  await mkdir(dirname(bookingsFilePath), { recursive: true })
  const temporaryPath = `${bookingsFilePath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(bookings, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  })
  await rename(temporaryPath, bookingsFilePath)
}

export function toPublicShashwathaSevaBooking(
  booking: StoredShashwathaSevaBooking,
): ShashwathaSevaBooking {
  const {
    idempotencyKey: _idempotencyKey,
    requestFingerprint: _requestFingerprint,
    ...publicBooking
  } = booking
  return publicBooking
}
