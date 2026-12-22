import type {
  MiscellaneousReceiptItemInput,
  MiscellaneousReceiptPaymentMode,
  NewMiscellaneousReceipt,
} from '../models/miscellaneousReceipt.js'
import { readPaymentBankId } from '../services/paymentBank.js'

export class MiscellaneousReceiptValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MiscellaneousReceiptValidationError'
  }
}

const paymentModes = new Set<MiscellaneousReceiptPaymentMode>(['CASH', 'UPI', 'ONLINE', 'CHEQUE'])

function asRecord(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new MiscellaneousReceiptValidationError(`${field} must be an object.`)
  }
  return value as Record<string, unknown>
}

function readMoney(value: unknown, field: string, minimum = 0): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < minimum ||
    !Number.isSafeInteger(Math.round(value * 100))
  ) {
    throw new MiscellaneousReceiptValidationError(
      minimum > 0 ? `${field} must be greater than zero.` : `${field} must be a non-negative amount.`,
    )
  }
  return Math.round(value * 100) / 100
}

function readOptionalText(value: unknown, field: string, maxLength: number): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string' || value.trim().length > maxLength) {
    throw new MiscellaneousReceiptValidationError(
      `${field} must be a text value of ${maxLength} characters or fewer.`,
    )
  }
  return value.trim() || undefined
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function readItem(value: unknown, index: number): MiscellaneousReceiptItemInput {
  const item = asRecord(value, `Receipt entry ${index + 1}`)
  if (Object.keys(item).some((key) => key !== 'itemId' && key !== 'amountRupees')) {
    throw new MiscellaneousReceiptValidationError(
      `Receipt entry ${index + 1} contains an unsupported field.`,
    )
  }
  if (typeof item.itemId !== 'string' || !item.itemId.trim()) {
    throw new MiscellaneousReceiptValidationError(`Select a receipt item for entry ${index + 1}.`)
  }
  return {
    itemId: item.itemId.trim(),
    amountRupees: readMoney(item.amountRupees, `Amount for entry ${index + 1}`, 0.01),
  }
}

export function parseMiscellaneousReceipt(value: unknown): NewMiscellaneousReceipt {
  const input = asRecord(value, 'Miscellaneous receipt')
  const allowedFields = new Set([
    'idempotencyKey',
    'sevedarId',
    'remarks',
    'paymentMode',
    'bankId',
    'transactionReference',
    'chequeNumber',
    'chequeDate',
    'amountReceivedRupees',
    'items',
  ])
  if (Object.keys(input).some((key) => !allowedFields.has(key))) {
    throw new MiscellaneousReceiptValidationError(
      'Miscellaneous receipt contains an unsupported field.',
    )
  }
  if (
    typeof input.idempotencyKey !== 'string' ||
    input.idempotencyKey.trim().length < 8 ||
    input.idempotencyKey.trim().length > 120
  ) {
    throw new MiscellaneousReceiptValidationError('A valid receipt request key is required.')
  }
  if (typeof input.sevedarId !== 'string' || !input.sevedarId.trim()) {
    throw new MiscellaneousReceiptValidationError('Select a Sevedar.')
  }
  const remarks = input.remarks ?? ''
  if (typeof remarks !== 'string' || remarks.length > 2000) {
    throw new MiscellaneousReceiptValidationError('Remarks must be 2000 characters or fewer.')
  }
  if (
    typeof input.paymentMode !== 'string' ||
    !paymentModes.has(input.paymentMode as MiscellaneousReceiptPaymentMode)
  ) {
    throw new MiscellaneousReceiptValidationError('Select a valid payment mode.')
  }
  const paymentMode = input.paymentMode as MiscellaneousReceiptPaymentMode
  const bankId = readPaymentBankId(
    paymentMode !== 'CASH',
    input.bankId,
    (message) => new MiscellaneousReceiptValidationError(message),
    paymentMode,
  )
  const transactionReference = readOptionalText(input.transactionReference, 'Transaction reference', 120)
  const chequeNumber = readOptionalText(input.chequeNumber, 'Cheque number', 80)
  const chequeDate = readOptionalText(input.chequeDate, 'Cheque date', 10)
  if (paymentMode === 'CHEQUE') {
    if (!chequeNumber) {
      throw new MiscellaneousReceiptValidationError('Enter the cheque number.')
    }
    if (!chequeDate || !isValidDate(chequeDate)) {
      throw new MiscellaneousReceiptValidationError('Enter a valid cheque date.')
    }
  } else if (chequeNumber || chequeDate) {
    throw new MiscellaneousReceiptValidationError('Cheque details are only valid for Cheque payments.')
  }
  if (paymentMode !== 'ONLINE' && transactionReference) {
    throw new MiscellaneousReceiptValidationError(
      'A transaction reference is only valid for Online payments.',
    )
  }
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new MiscellaneousReceiptValidationError('Add at least one receipt entry.')
  }

  return {
    idempotencyKey: input.idempotencyKey.trim(),
    sevedarId: input.sevedarId.trim(),
    remarks: remarks.trim(),
    paymentMode,
    ...(bankId ? { bankId } : {}),
    ...(transactionReference ? { transactionReference } : {}),
    ...(chequeNumber ? { chequeNumber } : {}),
    ...(chequeDate ? { chequeDate } : {}),
    amountReceivedRupees: readMoney(input.amountReceivedRupees, 'Amount received'),
    items: input.items.map(readItem),
  }
}
