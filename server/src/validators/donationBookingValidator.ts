import type {
  DonationBookingItemInput,
  NewDonationPaymentMode,
  NewDonationBooking,
} from '../models/donationBooking.js'
import { readPaymentBankId } from '../services/paymentBank.js'

export class DonationBookingValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DonationBookingValidationError'
  }
}

const paymentModes = new Set<NewDonationPaymentMode>([
  'CASH',
  'CHEQUE',
  'UPI',
  'POS',
])

function asRecord(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new DonationBookingValidationError(`${field} must be an object.`)
  }
  return value as Record<string, unknown>
}

function readMoney(value: unknown, field: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    !Number.isSafeInteger(Math.round(value * 100))
  ) {
    throw new DonationBookingValidationError(`${field} must be a non-negative amount.`)
  }
  return Math.round(value * 100) / 100
}

function readItem(value: unknown, index: number): DonationBookingItemInput {
  const item = asRecord(value, `Donation entry ${index + 1}`)
  const allowedFields = new Set(['donationTypeId', 'amountRupees'])
  if (Object.keys(item).some((key) => !allowedFields.has(key))) {
    throw new DonationBookingValidationError(
      `Donation entry ${index + 1} contains an unsupported field.`,
    )
  }
  if (typeof item.donationTypeId !== 'string' || !item.donationTypeId.trim()) {
    throw new DonationBookingValidationError(
      `Select a Donation Type for entry ${index + 1}.`,
    )
  }
  return {
    donationTypeId: item.donationTypeId.trim(),
    amountRupees: readMoney(item.amountRupees, `Amount for entry ${index + 1}`),
  }
}

export function parseDonationBooking(value: unknown): NewDonationBooking {
  const input = asRecord(value, 'Donation booking')
  const allowedFields = new Set([
    'idempotencyKey',
    'sevedarId',
    'donationIn',
    'remarks',
    'paymentMode',
    'bankId',
    'items',
  ])
  if (Object.keys(input).some((key) => !allowedFields.has(key))) {
    throw new DonationBookingValidationError(
      'Donation booking contains an unsupported field.',
    )
  }

  if (
    typeof input.idempotencyKey !== 'string' ||
    input.idempotencyKey.trim().length < 8 ||
    input.idempotencyKey.trim().length > 120
  ) {
    throw new DonationBookingValidationError('A valid booking request key is required.')
  }
  if (typeof input.sevedarId !== 'string' || !input.sevedarId.trim()) {
    throw new DonationBookingValidationError('Select a Donor.')
  }
  const donationIn = input.donationIn ?? 'AMOUNT'
  if (donationIn !== 'AMOUNT') {
    throw new DonationBookingValidationError('Select a valid Donation In option.')
  }
  const remarks = input.remarks ?? ''
  if (typeof remarks !== 'string' || remarks.length > 2000) {
    throw new DonationBookingValidationError('Remarks must be 2000 characters or fewer.')
  }
  if (
    typeof input.paymentMode !== 'string' ||
    !paymentModes.has(input.paymentMode as NewDonationPaymentMode)
  ) {
    throw new DonationBookingValidationError('Select a valid payment mode.')
  }
  const bankId = readPaymentBankId(
    input.paymentMode === 'UPI',
    input.bankId,
    (message) => new DonationBookingValidationError(message),
  )
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new DonationBookingValidationError('Add at least one donation entry.')
  }

  return {
    idempotencyKey: input.idempotencyKey.trim(),
    sevedarId: input.sevedarId.trim(),
    donationIn,
    remarks: remarks.trim(),
    paymentMode: input.paymentMode as NewDonationPaymentMode,
    ...(bankId ? { bankId } : {}),
    items: input.items.map(readItem),
  }
}
