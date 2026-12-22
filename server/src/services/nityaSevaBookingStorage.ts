import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type {
  NityaSevaBooking,
  NityaSevaBookingItem,
  NityaSevaPayment,
  StoredNityaSevaBooking,
} from '../models/nityaSevaBooking.js'
import type { SevedarDetails } from '../models/sevedar.js'

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const bookingsFilePath = resolve(repositoryDirectory, '../../data/nitya-seva-bookings.json')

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

function isBookingItem(value: unknown): value is NityaSevaBookingItem {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  return (
    typeof item.id === 'string' &&
    typeof item.nityaSevaId === 'string' &&
    typeof item.deityId === 'string' &&
    typeof item.deityName === 'string' &&
    typeof item.sevaName === 'string' &&
    typeof item.tokenPrefix === 'string' &&
    (item.tokenNumber === undefined ||
      (typeof item.tokenNumber === 'number' &&
        Number.isSafeInteger(item.tokenNumber) &&
        item.tokenNumber > 0)) &&
    typeof item.performanceDate === 'string' &&
    typeof item.quantity === 'number' &&
    typeof item.unitAmountRupees === 'number' &&
    typeof item.totalAmountRupees === 'number'
  )
}

function isPayment(value: unknown): value is NityaSevaPayment {
  if (typeof value !== 'object' || value === null) return false
  const payment = value as Record<string, unknown>
  return (
    typeof payment.id === 'string' &&
    ['CASH', 'CHEQUE', 'UPI', 'ONLINE', 'POS', 'ADVANCE_BOOKING', 'PARTIAL_PAYMENT']
      .includes(String(payment.mode)) &&
    typeof payment.totalAmountRupees === 'number' &&
    typeof payment.amountReceivedRupees === 'number' &&
    typeof payment.balanceAmountRupees === 'number' &&
    ['UNPAID', 'PARTIAL', 'PAID'].includes(String(payment.status)) &&
    typeof payment.createdAt === 'string'
  )
}

export function isStoredNityaSevaBooking(value: unknown): value is StoredNityaSevaBooking {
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

export async function readNityaSevaBookings(): Promise<StoredNityaSevaBooking[]> {
  let contents: string
  try {
    contents = await readFile(bookingsFilePath, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }

  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed) || !parsed.every(isStoredNityaSevaBooking)) {
    throw new Error('The local Nitya Seva bookings data file has an invalid format.')
  }

  return parsed
}

export async function writeNityaSevaBookings(
  bookings: StoredNityaSevaBooking[],
): Promise<void> {
  await mkdir(dirname(bookingsFilePath), { recursive: true })
  const temporaryPath = `${bookingsFilePath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(bookings, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  })
  await rename(temporaryPath, bookingsFilePath)
}

export function toPublicNityaSevaBooking(
  booking: StoredNityaSevaBooking,
): NityaSevaBooking {
  const {
    idempotencyKey: _idempotencyKey,
    requestFingerprint: _requestFingerprint,
    ...publicBooking
  } = booking
  return publicBooking
}
