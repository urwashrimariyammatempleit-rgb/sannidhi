import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type {
  DonationBooking,
  DonationBookingItem,
  DonationPaymentStatus,
  NewDonationBooking,
  StoredDonationBooking,
} from '../models/donationBooking.js'
import { DonationBookingValidationError } from '../validators/donationBookingValidator.js'
import { listDonationTypes } from './donationTypeRepository.js'
import { getSevedarById, SevedarNotFoundError } from './sevedarRepository.js'
import { resolvePaymentBank } from './paymentBank.js'
import { serializeMasterWrite } from './masterWriteQueue.js'
import { issueReceiptNumber } from './receiptNumberRepository.js'

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const bookingsFilePath = resolve(repositoryDirectory, '../../data/donation-transactions.json')

export class DonationBookingConflictError extends Error {
  constructor() {
    super('This booking request key was already used for different donation details.')
    this.name = 'DonationBookingConflictError'
  }
}

export class DonationBookingNotFoundError extends Error {
  constructor() {
    super('Donation booking not found.')
    this.name = 'DonationBookingNotFoundError'
  }
}

function requestFingerprint(input: NewDonationBooking): string {
  const canonicalInput = {
    sevedarId: input.sevedarId,
    donationIn: input.donationIn,
    remarks: input.remarks,
    paymentMode: input.paymentMode,
    ...(input.bankId ? { bankId: input.bankId } : {}),
  }
  return createHash('sha256').update(JSON.stringify(canonicalInput)).digest('hex')
}

function statusFromBalance(
  balancePaise: number,
  amountReceivedPaise: number,
): DonationPaymentStatus {
  if (balancePaise === 0) return 'PAID'
  return amountReceivedPaise > 0 ? 'PARTIAL' : 'UNPAID'
}

function isDonationBookingItem(value: unknown): value is DonationBookingItem {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  return (
    typeof item.id === 'string' &&
    typeof item.donationTypeId === 'string' &&
    typeof item.donationType === 'string' &&
    (item.tokenPrefix === undefined || typeof item.tokenPrefix === 'string') &&
    (item.tokenNumbers === undefined ||
      (Array.isArray(item.tokenNumbers) &&
        item.tokenNumbers.every((token) => typeof token === 'string'))) &&
    typeof item.quantity === 'number' &&
    typeof item.unitAmountRupees === 'number' &&
    typeof item.totalAmountRupees === 'number' &&
    typeof item.isCorpusFund === 'boolean' &&
    typeof item.ledgerName === 'string' &&
    typeof item.linkWithInventory === 'boolean'
  )
}

function isSevedarSnapshot(value: unknown): value is DonationBooking['sevedar'] {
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

function isPayment(value: unknown): value is DonationBooking['payment'] {
  if (typeof value !== 'object' || value === null) return false
  const payment = value as Record<string, unknown>
  return (
    typeof payment.id === 'string' &&
    ['CASH', 'CHEQUE', 'ONLINE', 'POS', 'UPI', 'ADVANCE_BOOKING'].includes(
      String(payment.mode),
    ) &&
    typeof payment.totalAmountRupees === 'number' &&
    typeof payment.amountReceivedRupees === 'number' &&
    typeof payment.balanceAmountRupees === 'number' &&
    ['UNPAID', 'PARTIAL', 'PAID'].includes(String(payment.status)) &&
    typeof payment.createdAt === 'string'
  )
}

function isStoredDonationBooking(value: unknown): value is StoredDonationBooking {
  if (typeof value !== 'object' || value === null) return false
  const booking = value as Record<string, unknown>
  return (
    typeof booking.id === 'string' &&
    typeof booking.receiptNumber === 'string' &&
    typeof booking.createdAt === 'string' &&
    typeof booking.sevedarId === 'string' &&
    isSevedarSnapshot(booking.sevedar) &&
    (!('donationIn' in booking) || booking.donationIn === 'AMOUNT') &&
    (!('remarks' in booking) || typeof booking.remarks === 'string') &&
    Array.isArray(booking.items) &&
    booking.items.length > 0 &&
    booking.items.every(isDonationBookingItem) &&
    typeof booking.totalAmountRupees === 'number' &&
    isPayment(booking.payment) &&
    typeof booking.idempotencyKey === 'string' &&
    typeof booking.requestFingerprint === 'string'
  )
}

export async function readDonationBookings(): Promise<StoredDonationBooking[]> {
  let contents: string
  try {
    contents = await readFile(bookingsFilePath, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }

  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed) || !parsed.every(isStoredDonationBooking)) {
    throw new Error('The local Donation transactions data file has an invalid format.')
  }
  return parsed
}

async function writeDonationBookings(bookings: StoredDonationBooking[]): Promise<void> {
  await mkdir(dirname(bookingsFilePath), { recursive: true })
  const temporaryPath = `${bookingsFilePath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(bookings, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  })
  await rename(temporaryPath, bookingsFilePath)
}

export function toPublicDonationBooking(booking: StoredDonationBooking): DonationBooking {
  const {
    idempotencyKey: _idempotencyKey,
    requestFingerprint: _requestFingerprint,
    items,
    ...publicBooking
  } = booking
  return {
    ...publicBooking,
    items: items.map((item) => ({
      id: item.id,
      donationTypeId: item.donationTypeId,
      donationType: item.donationType,
      quantity: item.quantity,
      unitAmountRupees: item.unitAmountRupees,
      totalAmountRupees: item.totalAmountRupees,
      isCorpusFund: item.isCorpusFund,
      ledgerName: item.ledgerName,
      linkWithInventory: item.linkWithInventory,
    })),
  }
}

export function listDonationBookings(): Promise<DonationBooking[]> {
  return readDonationBookings().then((bookings) =>
    bookings
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map(toPublicDonationBooking),
  )
}

export async function getDonationBookingById(
  bookingId: string,
): Promise<DonationBooking | undefined> {
  const bookings = await readDonationBookings()
  const booking = bookings.find((record) => record.id === bookingId)
  return booking ? toPublicDonationBooking(booking) : undefined
}

export function createDonationBooking(
  input: NewDonationBooking,
  createdByUserId?: string,
): Promise<{ booking: DonationBooking; created: boolean }> {
  return serializeMasterWrite(async () => {
    const bookings = await readDonationBookings()
    const fingerprint = requestFingerprint(input)
    const existing = bookings.find(
      (booking) => booking.idempotencyKey === input.idempotencyKey,
    )
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) {
        throw new DonationBookingConflictError()
      }
      return { booking: toPublicDonationBooking(existing), created: false }
    }

    const sevedar = await getSevedarById(input.sevedarId)
    if (!sevedar) throw new SevedarNotFoundError()
    const paymentBank = await resolvePaymentBank(
      input.bankId,
      (message) => new DonationBookingValidationError(message),
    )

    const masters = await listDonationTypes()
    const masterById = new Map(masters.map((master) => [master.id, master]))
    let totalAmountPaise = 0
    const items: DonationBookingItem[] = []

    for (const [index, inputItem] of input.items.entries()) {
      const master = masterById.get(inputItem.donationTypeId)
      if (!master) {
        throw new DonationBookingValidationError(
          `Donation Type for entry ${index + 1} no longer exists.`,
        )
      }

      const amountPaise = Math.round(inputItem.amountRupees * 100)
      const lineTotalPaise = amountPaise
      if (
        !Number.isSafeInteger(amountPaise) ||
        !Number.isSafeInteger(lineTotalPaise) ||
        !Number.isSafeInteger(totalAmountPaise + lineTotalPaise)
      ) {
        throw new DonationBookingValidationError('The donation total is too large to process.')
      }
      totalAmountPaise += lineTotalPaise

      items.push({
        id: randomUUID(),
        donationTypeId: master.id,
        donationType: master.donationType,
        quantity: 1,
        unitAmountRupees: amountPaise / 100,
        totalAmountRupees: lineTotalPaise / 100,
        isCorpusFund: master.isCorpusFund,
        ledgerName: master.ledgerName,
        linkWithInventory: master.linkWithInventory,
      })
    }

    // The donation amount entered is the amount received in full.
    const amountReceivedPaise = totalAmountPaise
    const balanceAmountPaise = totalAmountPaise - amountReceivedPaise
    const status = statusFromBalance(balanceAmountPaise, amountReceivedPaise)
    const bookingTime = new Date()
    const createdAt = bookingTime.toISOString()
    const receiptNumber = await issueReceiptNumber('DO', bookingTime)

    const booking: StoredDonationBooking = {
      id: randomUUID(),
      ...(createdByUserId ? { createdByUserId } : {}),
      receiptNumber,
      createdAt,
      sevedarId: sevedar.id,
      sevedar: {
        firstName: sevedar.firstName,
        lastName: sevedar.lastName,
        primaryMobile: sevedar.primaryMobile,
        address: sevedar.address,
        panCardNumber: sevedar.panCardNumber,
        familyCode: sevedar.familyCode,
      },
      donationIn: input.donationIn,
      remarks: input.remarks,
      items,
      totalAmountRupees: totalAmountPaise / 100,
      payment: {
        id: randomUUID(),
        mode: input.paymentMode,
        ...paymentBank,
        totalAmountRupees: totalAmountPaise / 100,
        amountReceivedRupees: amountReceivedPaise / 100,
        balanceAmountRupees: balanceAmountPaise / 100,
        status,
        createdAt,
      },
      idempotencyKey: input.idempotencyKey,
      requestFingerprint: fingerprint,
    }

    await writeDonationBookings([...bookings, booking])
    return { booking: toPublicDonationBooking(booking), created: true }
  })
}
