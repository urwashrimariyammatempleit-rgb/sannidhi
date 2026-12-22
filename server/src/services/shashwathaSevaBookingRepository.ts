import { createHash, randomUUID } from 'node:crypto'
import type {
  NewShashwathaSevaBooking,
  ShashwathaSevaBooking,
  ShashwathaSevaBookingItem,
  ShashwathaSevaPaymentStatus,
  StoredShashwathaSevaBooking,
} from '../models/shashwathaSevaBooking.js'
import { ShashwathaSevaBookingValidationError } from '../validators/shashwathaSevaBookingValidator.js'
import { DeityNotFoundError, getDeityById } from './deityRepository.js'
import { serializeMasterWrite } from './masterWriteQueue.js'
import {
  listShashwathaSevas,
  ShashwathaSevaNotFoundError,
} from './shashwathaSevaRepository.js'
import {
  readShashwathaSevaBookings,
  toPublicShashwathaSevaBooking,
  writeShashwathaSevaBookings,
} from './shashwathaSevaBookingStorage.js'
import { getSevedarById, SevedarNotFoundError } from './sevedarRepository.js'
import { resolvePaymentBank } from './paymentBank.js'
import { issueReceiptNumber } from './receiptNumberRepository.js'

export class ShashwathaSevaBookingConflictError extends Error {
  constructor() {
    super('This booking request key was already used for different booking details.')
    this.name = 'ShashwathaSevaBookingConflictError'
  }
}

export class ShashwathaSevaBookingNotFoundError extends Error {
  constructor() {
    super('Shashwatha Seva booking not found.')
    this.name = 'ShashwathaSevaBookingNotFoundError'
  }
}

function requestFingerprint(input: NewShashwathaSevaBooking): string {
  const canonicalInput = {
    sevedarId: input.sevedarId,
    sevaInNameOf: input.sevaInNameOf,
    remarks: input.remarks,
    sendPrasad: input.sendPrasad,
    paymentMode: input.paymentMode,
    ...(input.bankId ? { bankId: input.bankId } : {}),
    items: input.items,
  }
  return createHash('sha256').update(JSON.stringify(canonicalInput)).digest('hex')
}

function receiptDatePart(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((datePart) => datePart.type === type)?.value ?? ''
  return `${part('year')}${part('month')}${part('day')}`
}

function statusFromBalance(
  balancePaise: number,
  amountReceivedPaise: number,
): ShashwathaSevaPaymentStatus {
  if (balancePaise === 0) return 'PAID'
  return amountReceivedPaise > 0 ? 'PARTIAL' : 'UNPAID'
}

export function listShashwathaSevaBookingsForSevedar(
  sevedarId: string,
): Promise<ShashwathaSevaBooking[]> {
  return readShashwathaSevaBookings().then((bookings) =>
    bookings
      .filter((booking) => booking.sevedarId === sevedarId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map(toPublicShashwathaSevaBooking),
  )
}

export function listShashwathaSevaBookings(): Promise<ShashwathaSevaBooking[]> {
  return readShashwathaSevaBookings().then((bookings) =>
    bookings
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map(toPublicShashwathaSevaBooking),
  )
}

export async function getShashwathaSevaBookingById(
  bookingId: string,
): Promise<ShashwathaSevaBooking | undefined> {
  const bookings = await readShashwathaSevaBookings()
  const booking = bookings.find((record) => record.id === bookingId)
  return booking ? toPublicShashwathaSevaBooking(booking) : undefined
}

export function createShashwathaSevaBooking(
  input: NewShashwathaSevaBooking,
  createdByUserId?: string,
): Promise<{ booking: ShashwathaSevaBooking; created: boolean }> {
  return serializeMasterWrite(async () => {
    const bookings = await readShashwathaSevaBookings()
    const fingerprint = requestFingerprint(input)
    const existing = bookings.find(
      (booking) => booking.idempotencyKey === input.idempotencyKey,
    )
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) {
        throw new ShashwathaSevaBookingConflictError()
      }
      return { booking: toPublicShashwathaSevaBooking(existing), created: false }
    }

    const sevedar = await getSevedarById(input.sevedarId)
    if (!sevedar) throw new SevedarNotFoundError()
    const paymentBank = await resolvePaymentBank(
      input.bankId,
      (message) => new ShashwathaSevaBookingValidationError(message),
    )

    const masters = await listShashwathaSevas()
    const masterById = new Map(masters.map((master) => [master.id, master]))
    const bookingTime = new Date()
    const createdAt = bookingTime.toISOString()
    const createdDate = receiptDatePart(bookingTime)
    let totalAmountPaise = 0
    const items: ShashwathaSevaBookingItem[] = []

    for (const item of input.items) {
      const master = masterById.get(item.shashwathaSevaId)
      if (!master) throw new ShashwathaSevaNotFoundError()

      const deity = await getDeityById(master.deityId)
      if (!deity) throw new DeityNotFoundError()

      if (!master.isAmountEditable && item.customAmountRupees !== undefined) {
        throw new ShashwathaSevaBookingValidationError(
          `${master.sevaName} has a fixed amount.`,
        )
      }
      const unitAmountRupees = item.customAmountRupees ?? master.amount
      if (unitAmountRupees < master.minimumAmount) {
        throw new ShashwathaSevaBookingValidationError(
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
        throw new ShashwathaSevaBookingValidationError(
          'The booking total is too large to process.',
        )
      }
      totalAmountPaise += lineTotalPaise

      items.push({
        id: randomUUID(),
        shashwathaSevaId: master.id,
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
      throw new ShashwathaSevaBookingValidationError(
        'Cash Received cannot exceed the total payment.',
      )
    }
    const balanceAmountPaise = totalAmountPaise - amountReceivedPaise
    const status = statusFromBalance(balanceAmountPaise, amountReceivedPaise)
    const receiptNumber = await issueReceiptNumber('SHW', bookingTime)

    const booking: StoredShashwathaSevaBooking = {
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

    await writeShashwathaSevaBookings([...bookings, booking])
    return { booking: toPublicShashwathaSevaBooking(booking), created: true }
  })
}
