import type {
  NewShashwathaSevaBooking,
  ShashwathaSevaBookingItemInput,
  ShashwathaSevaPaymentMode,
} from '../models/shashwathaSevaBooking.js'
import { readPaymentBankId } from '../services/paymentBank.js'

export class ShashwathaSevaBookingValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ShashwathaSevaBookingValidationError'
  }
}

const paymentModes = new Set<ShashwathaSevaPaymentMode>([
  'CASH',
  'CHEQUE',
  'UPI',
  'ADVANCE_BOOKING',
])

function asRecord(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ShashwathaSevaBookingValidationError(`${field} must be an object.`)
  }
  return value as Record<string, unknown>
}

function readText(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== 'string') {
    throw new ShashwathaSevaBookingValidationError(`${field} must be text.`)
  }

  const text = value.trim().normalize('NFC')
  if (text.length > maxLength) {
    throw new ShashwathaSevaBookingValidationError(
      `${field} cannot exceed ${maxLength} characters.`,
    )
  }
  return text
}

function readMoney(value: unknown, field: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    !Number.isSafeInteger(Math.round(value * 100))
  ) {
    throw new ShashwathaSevaBookingValidationError(
      `${field} must be a non-negative amount.`,
    )
  }

  return Math.round(value * 100) / 100
}

function readItem(value: unknown, index: number): ShashwathaSevaBookingItemInput {
  const item = asRecord(value, `Seva entry ${index + 1}`)
  const allowedFields = new Set([
    'shashwathaSevaId',
    'quantity',
    'performanceDate',
    'customAmountRupees',
  ])
  if (Object.keys(item).some((key) => !allowedFields.has(key))) {
    throw new ShashwathaSevaBookingValidationError(
      `Seva entry ${index + 1} contains an unsupported field.`,
    )
  }

  if (typeof item.shashwathaSevaId !== 'string' || !item.shashwathaSevaId.trim()) {
    throw new ShashwathaSevaBookingValidationError(
      `Select a Shashwatha Seva for entry ${index + 1}.`,
    )
  }
  if (
    typeof item.quantity !== 'number' ||
    !Number.isSafeInteger(item.quantity) ||
    item.quantity < 1
  ) {
    throw new ShashwathaSevaBookingValidationError(
      `Quantity for entry ${index + 1} must be a positive whole number.`,
    )
  }
  if (
    typeof item.performanceDate !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(item.performanceDate)
  ) {
    throw new ShashwathaSevaBookingValidationError(
      `Select a valid performance date for entry ${index + 1}.`,
    )
  }
  const date = new Date(`${item.performanceDate}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== item.performanceDate) {
    throw new ShashwathaSevaBookingValidationError(
      `Select a valid performance date for entry ${index + 1}.`,
    )
  }

  return {
    shashwathaSevaId: item.shashwathaSevaId.trim(),
    quantity: item.quantity,
    performanceDate: item.performanceDate,
    ...(item.customAmountRupees === undefined
      ? {}
      : { customAmountRupees: readMoney(item.customAmountRupees, 'Amount') }),
  }
}

export function parseShashwathaSevaBooking(
  value: unknown,
): NewShashwathaSevaBooking {
  const input = asRecord(value, 'Booking')
  const allowedFields = new Set([
    'idempotencyKey',
    'sevedarId',
    'sevaInNameOf',
    'remarks',
    'sendPrasad',
    'paymentMode',
    'bankId',
    'amountReceivedRupees',
    'items',
  ])
  if (Object.keys(input).some((key) => !allowedFields.has(key))) {
    throw new ShashwathaSevaBookingValidationError(
      'Booking contains an unsupported field.',
    )
  }

  if (
    typeof input.idempotencyKey !== 'string' ||
    input.idempotencyKey.trim().length < 8 ||
    input.idempotencyKey.trim().length > 120
  ) {
    throw new ShashwathaSevaBookingValidationError(
      'A valid booking request key is required.',
    )
  }
  if (typeof input.sevedarId !== 'string' || !input.sevedarId.trim()) {
    throw new ShashwathaSevaBookingValidationError('Select a Sevedar.')
  }
  if (typeof input.sendPrasad !== 'boolean') {
    throw new ShashwathaSevaBookingValidationError(
      'Select whether to send Prasad.',
    )
  }
  if (
    typeof input.paymentMode !== 'string' ||
    !paymentModes.has(input.paymentMode as ShashwathaSevaPaymentMode)
  ) {
    throw new ShashwathaSevaBookingValidationError('Select a valid payment mode.')
  }
  const bankId = readPaymentBankId(
    input.paymentMode === 'UPI',
    input.bankId,
    (message) => new ShashwathaSevaBookingValidationError(message),
  )
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new ShashwathaSevaBookingValidationError('Add at least one seva entry.')
  }

  return {
    idempotencyKey: input.idempotencyKey.trim(),
    sevedarId: input.sevedarId.trim(),
    sevaInNameOf: readText(input.sevaInNameOf, 'Seva in Name Of', 200),
    remarks: readText(input.remarks, 'Remarks', 1000),
    sendPrasad: input.sendPrasad,
    paymentMode: input.paymentMode as ShashwathaSevaPaymentMode,
    ...(bankId ? { bankId } : {}),
    amountReceivedRupees: readMoney(input.amountReceivedRupees, 'Cash Received'),
    items: input.items.map(readItem),
  }
}
