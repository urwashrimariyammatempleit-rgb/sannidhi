import type {
  NewNityaSevaBooking,
  NityaSevaBookingItemInput,
  NityaSevaPaymentMode,
} from '../models/nityaSevaBooking.js'
import { readPaymentBankId } from '../services/paymentBank.js'

export class NityaSevaBookingValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NityaSevaBookingValidationError'
  }
}

const paymentModes = new Set<NityaSevaPaymentMode>([
  'CASH',
  'CHEQUE',
  'UPI',
  'ADVANCE_BOOKING',
])

function asRecord(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new NityaSevaBookingValidationError(`${field} must be an object.`)
  }
  return value as Record<string, unknown>
}

function readText(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== 'string') {
    throw new NityaSevaBookingValidationError(`${field} must be text.`)
  }

  const text = value.trim().normalize('NFC')
  if (text.length > maxLength) {
    throw new NityaSevaBookingValidationError(`${field} cannot exceed ${maxLength} characters.`)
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
    throw new NityaSevaBookingValidationError(`${field} must be a non-negative amount.`)
  }

  return Math.round(value * 100) / 100
}

function readItem(value: unknown, index: number): NityaSevaBookingItemInput {
  const item = asRecord(value, `Seva entry ${index + 1}`)
  const allowedFields = new Set([
    'nityaSevaId',
    'quantity',
    'performanceDate',
    'customAmountRupees',
  ])
  if (Object.keys(item).some((key) => !allowedFields.has(key))) {
    throw new NityaSevaBookingValidationError(
      `Seva entry ${index + 1} contains an unsupported field.`,
    )
  }

  if (typeof item.nityaSevaId !== 'string' || !item.nityaSevaId.trim()) {
    throw new NityaSevaBookingValidationError(`Select a Nitya Seva for entry ${index + 1}.`)
  }
  if (
    typeof item.quantity !== 'number' ||
    !Number.isSafeInteger(item.quantity) ||
    item.quantity < 1
  ) {
    throw new NityaSevaBookingValidationError(
      `Quantity for entry ${index + 1} must be a positive whole number.`,
    )
  }
  if (
    typeof item.performanceDate !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(item.performanceDate)
  ) {
    throw new NityaSevaBookingValidationError(
      `Select a valid performance date for entry ${index + 1}.`,
    )
  }
  const date = new Date(`${item.performanceDate}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== item.performanceDate) {
    throw new NityaSevaBookingValidationError(
      `Select a valid performance date for entry ${index + 1}.`,
    )
  }

  return {
    nityaSevaId: item.nityaSevaId.trim(),
    quantity: item.quantity,
    performanceDate: item.performanceDate,
    ...(item.customAmountRupees === undefined
      ? {}
      : { customAmountRupees: readMoney(item.customAmountRupees, 'Amount') }),
  }
}

export function parseNityaSevaBooking(value: unknown): NewNityaSevaBooking {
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
    throw new NityaSevaBookingValidationError('Booking contains an unsupported field.')
  }

  if (
    typeof input.idempotencyKey !== 'string' ||
    input.idempotencyKey.trim().length < 8 ||
    input.idempotencyKey.trim().length > 120
  ) {
    throw new NityaSevaBookingValidationError('A valid booking request key is required.')
  }
  if (typeof input.sevedarId !== 'string' || !input.sevedarId.trim()) {
    throw new NityaSevaBookingValidationError('Select a Sevedar.')
  }
  if (typeof input.sendPrasad !== 'boolean') {
    throw new NityaSevaBookingValidationError('Select whether to send Prasad.')
  }
  if (typeof input.paymentMode !== 'string' || !paymentModes.has(input.paymentMode as NityaSevaPaymentMode)) {
    throw new NityaSevaBookingValidationError('Select a valid payment mode.')
  }
  const bankId = readPaymentBankId(
    input.paymentMode === 'UPI',
    input.bankId,
    (message) => new NityaSevaBookingValidationError(message),
  )
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new NityaSevaBookingValidationError('Add at least one seva entry.')
  }

  return {
    idempotencyKey: input.idempotencyKey.trim(),
    sevedarId: input.sevedarId.trim(),
    sevaInNameOf: readText(input.sevaInNameOf, 'Seva in Name Of', 200),
    remarks: readText(input.remarks, 'Remarks', 1000),
    sendPrasad: input.sendPrasad,
    paymentMode: input.paymentMode as NityaSevaPaymentMode,
    ...(bankId ? { bankId } : {}),
    amountReceivedRupees: readMoney(input.amountReceivedRupees, 'Cash Received'),
    items: input.items.map(readItem),
  }
}
