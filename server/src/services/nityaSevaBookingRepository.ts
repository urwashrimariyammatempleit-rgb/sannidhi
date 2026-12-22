import { createHash, randomUUID } from 'node:crypto'
import type {
  NewNityaSevaBooking,
  NityaSevaBooking,
  NityaSevaBookingItem,
  NityaSevaBookingPaymentSummary,
  NityaSevaBookingReportFilters,
  NityaSevaPaymentStatus,
  StoredNityaSevaBooking,
} from '../models/nityaSevaBooking.js'
import { DeityNotFoundError, getDeityById } from './deityRepository.js'
import { listNityaSevas, NityaSevaNotFoundError } from './nityaSevaRepository.js'
import { serializeMasterWrite } from './masterWriteQueue.js'
import { getSevedarById, SevedarNotFoundError } from './sevedarRepository.js'
import {
  readNityaSevaBookings,
  toPublicNityaSevaBooking,
  writeNityaSevaBookings,
} from './nityaSevaBookingStorage.js'
import { resolvePaymentBank } from './paymentBank.js'
import { reserveNityaSevaTokenNumbers } from './nityaSevaTokenCounterRepository.js'
import { issueReceiptNumber } from './receiptNumberRepository.js'
import { NityaSevaBookingValidationError } from '../validators/nityaSevaBookingValidator.js'

export class NityaSevaBookingConflictError extends Error {
  constructor() {
    super('This booking request key was already used for different booking details.')
    this.name = 'NityaSevaBookingConflictError'
  }
}

export class NityaSevaBookingNotFoundError extends Error {
  constructor() {
    super('Nitya Seva booking not found.')
    this.name = 'NityaSevaBookingNotFoundError'
  }
}

function requestFingerprint(input: NewNityaSevaBooking): string {
  const canonicalInput = {
    sevedarId: input.sevedarId,
    sevaInNameOf: input.sevaInNameOf,
    remarks: input.remarks,
    sendPrasad: input.sendPrasad,
    paymentMode: input.paymentMode,
    ...(input.bankId ? { bankId: input.bankId } : {}),
    amountReceivedRupees: input.amountReceivedRupees,
    items: input.items,
  }
  return createHash('sha256').update(JSON.stringify(canonicalInput)).digest('hex')
}

function receiptDatePart(date: Date): string {
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    dateParts.find((datePart) => datePart.type === type)?.value ?? ''
  return `${part('year')}${part('month')}${part('day')}`
}

function templeDateKey(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''

  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    dateParts.find((datePart) => datePart.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function reportSearchText(booking: StoredNityaSevaBooking): string {
  const paymentModeLabels = {
    CASH: 'Cash',
    CHEQUE: 'Cheque',
    UPI: 'UPI',
    ONLINE: 'Online',
    POS: 'POS',
    ADVANCE_BOOKING: 'Advance Booking',
    PARTIAL_PAYMENT: 'Partial Payment',
  } as const
  const receiptDate = new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(booking.createdAt))

  return [
    booking.receiptNumber,
    `${booking.sevedar.firstName} ${booking.sevedar.lastName}`,
    paymentModeLabels[booking.payment.mode],
    booking.totalAmountRupees,
    booking.payment.amountReceivedRupees,
    receiptDate,
    ...booking.items.flatMap((item) => [item.deityName, item.sevaName, item.tokenPrefix]),
  ]
    .join(' ')
    .toLocaleLowerCase()
}

function statusFromBalance(balancePaise: number, amountReceivedPaise: number): NityaSevaPaymentStatus {
  if (balancePaise === 0) return 'PAID'
  return amountReceivedPaise > 0 ? 'PARTIAL' : 'UNPAID'
}

export function listNityaSevaBookingsForSevedar(
  sevedarId: string,
): Promise<NityaSevaBooking[]> {
  return readNityaSevaBookings().then((bookings) =>
    bookings
      .filter((booking) => booking.sevedarId === sevedarId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map(toPublicNityaSevaBooking),
  )
}

export function listNityaSevaBookings(): Promise<NityaSevaBooking[]> {
  return readNityaSevaBookings().then((bookings) =>
    bookings
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map(toPublicNityaSevaBooking),
  )
}

export async function getNityaSevaBookingPaymentSummary(
  filters: NityaSevaBookingReportFilters,
): Promise<NityaSevaBookingPaymentSummary> {
  const bookings = await readNityaSevaBookings()
  const totalsPaise = { cash: 0, upi: 0, cheque: 0, other: 0 }
  const search = filters.search?.trim().toLocaleLowerCase() ?? ''

  for (const booking of bookings) {
    if ((booking as typeof booking & { status?: string }).status === 'CANCELLED') continue
    const date = templeDateKey(booking.createdAt)
    if (!date || date < filters.fromDate || date > filters.toDate) continue
    if (search && !reportSearchText(booking).includes(search)) continue

    const matchesMasters = booking.items.some(
      (item) =>
        (!filters.deityId || item.deityId === filters.deityId) &&
        (!filters.nityaSevaId || item.nityaSevaId === filters.nityaSevaId),
    )
    if (!matchesMasters) continue

    const amountReceivedPaise = Math.round(booking.payment.amountReceivedRupees * 100)
    switch (booking.payment.mode) {
      case 'CASH':
        totalsPaise.cash += amountReceivedPaise
        break
      case 'UPI':
        totalsPaise.upi += amountReceivedPaise
        break
      case 'CHEQUE':
        totalsPaise.cheque += amountReceivedPaise
        break
      default:
        totalsPaise.other += amountReceivedPaise
    }
  }

  const cash = totalsPaise.cash / 100
  const upi = totalsPaise.upi / 100
  const cheque = totalsPaise.cheque / 100
  const other = totalsPaise.other / 100
  return {
    cash,
    upi,
    cheque,
    other,
    total: (totalsPaise.cash + totalsPaise.upi + totalsPaise.cheque + totalsPaise.other) / 100,
  }
}

export async function getNityaSevaBookingById(
  bookingId: string,
): Promise<NityaSevaBooking | undefined> {
  const bookings = await readNityaSevaBookings()
  const booking = bookings.find((record) => record.id === bookingId)
  return booking ? toPublicNityaSevaBooking(booking) : undefined
}

export function createNityaSevaBooking(
  input: NewNityaSevaBooking,
  createdByUserId?: string,
): Promise<{ booking: NityaSevaBooking; created: boolean }> {
  return serializeMasterWrite(async () => {
    const bookings = await readNityaSevaBookings()
    const fingerprint = requestFingerprint(input)
    const existing = bookings.find(
      (booking) => booking.idempotencyKey === input.idempotencyKey,
    )
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) {
        throw new NityaSevaBookingConflictError()
      }
      return { booking: toPublicNityaSevaBooking(existing), created: false }
    }

    const sevedar = await getSevedarById(input.sevedarId)
    if (!sevedar) throw new SevedarNotFoundError()
    const paymentBank = await resolvePaymentBank(
      input.bankId,
      (message) => new NityaSevaBookingValidationError(message),
    )

    const nityaSevas = await listNityaSevas()
    const masterById = new Map(nityaSevas.map((seva) => [seva.id, seva]))
    const bookingTime = new Date()
    const createdAt = bookingTime.toISOString()
    const createdDate = receiptDatePart(bookingTime)
    let totalAmountPaise = 0

    const items: NityaSevaBookingItem[] = []
    for (const [index, item] of input.items.entries()) {
      const master = masterById.get(item.nityaSevaId)
      if (!master) throw new NityaSevaNotFoundError()

      const deity = await getDeityById(master.deityId)
      if (!deity) throw new DeityNotFoundError()

      if (!master.isAmountEditable && item.customAmountRupees !== undefined) {
        throw new NityaSevaBookingValidationError(
          `${master.sevaName} has a fixed amount.`,
        )
      }
      const unitAmountRupees = item.customAmountRupees ?? master.amount
      if (unitAmountRupees < master.minimumAmount) {
        throw new NityaSevaBookingValidationError(
          `Amount for ${master.sevaName} cannot be below its minimum amount.`,
        )
      }

      const unitAmountPaise = Math.round(unitAmountRupees * 100)
      const lineTotalPaise = unitAmountPaise * item.quantity
      if (
        !Number.isSafeInteger(unitAmountPaise) ||
        !Number.isSafeInteger(lineTotalPaise) ||
        !Number.isSafeInteger(totalAmountPaise + lineTotalPaise)
      ) {
        throw new NityaSevaBookingValidationError('The booking total is too large to process.')
      }
      totalAmountPaise += lineTotalPaise

      items.push({
        id: randomUUID(),
        nityaSevaId: master.id,
        deityId: master.deityId,
        deityName: deity.name,
        sevaName: master.sevaName,
        tokenPrefix: master.tokenPrefix,
        performanceDate: master.disableSevaDate ? createdDate : item.performanceDate,
        quantity: item.quantity,
        unitAmountRupees: unitAmountPaise / 100,
        totalAmountRupees: lineTotalPaise / 100,
      })
    }

    const amountReceivedPaise = Math.round(input.amountReceivedRupees * 100)
    if (amountReceivedPaise > totalAmountPaise) {
      throw new NityaSevaBookingValidationError(
        'Cash Received cannot exceed the total payment.',
      )
    }
    const balanceAmountPaise = totalAmountPaise - amountReceivedPaise
    const status = statusFromBalance(balanceAmountPaise, amountReceivedPaise)
    const receiptNumber = await issueReceiptNumber('NS', bookingTime)

    // Tokens are reserved before the receipt write; failed writes leave gaps rather than reusing numbers.
    const tokenNumbers = await reserveNityaSevaTokenNumbers(items.map((item) => item.nityaSevaId))
    const tokenizedItems = items.map((item, index) => ({
      ...item,
      tokenNumber: tokenNumbers[index],
    }))

    const booking: StoredNityaSevaBooking = {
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
      sevaInNameOf: input.sevaInNameOf,
      remarks: input.remarks,
      sendPrasad: input.sendPrasad,
      items: tokenizedItems,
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

    await writeNityaSevaBookings([...bookings, booking])
    return { booking: toPublicNityaSevaBooking(booking), created: true }
  })
}
