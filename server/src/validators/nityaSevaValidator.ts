import type { NityaSevaDetails } from '../models/nityaSeva.js'

export class NityaSevaValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NityaSevaValidationError'
  }
}

const allowedFields = new Set([
  'sevaNumber',
  'deityId',
  'sevaName',
  'amount',
  'tokenPrefix',
  'bhatSevaPayment',
  'actualExpense',
  'sevaToGod',
  'minimumAmount',
  'ledgerName',
  'isAmountEditable',
  'requireSevedarDetails',
  'disableSevaDate',
  'isCapping',
  'linkWithInventory',
])

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new NityaSevaValidationError('A Nitya Seva object is required.')
  }

  const input = value as Record<string, unknown>
  if (Object.keys(input).some((key) => !allowedFields.has(key))) {
    throw new NityaSevaValidationError('Nitya Seva contains an unsupported field.')
  }

  return input
}

function requiredText(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== 'string') {
    throw new NityaSevaValidationError(`${field} is required.`)
  }

  const text = value.trim().normalize('NFC')
  if (!text || text.length > maxLength) {
    throw new NityaSevaValidationError(
      `${field} must contain 1 to ${maxLength} characters.`,
    )
  }

  return text
}

function optionalText(value: unknown, field: string, maxLength: number): string {
  if (value === undefined) return ''
  if (typeof value !== 'string') {
    throw new NityaSevaValidationError(`${field} must be text.`)
  }

  const text = value.trim().normalize('NFC')
  if (text.length > maxLength) {
    throw new NityaSevaValidationError(`${field} cannot exceed ${maxLength} characters.`)
  }

  return text
}

function readAmount(value: unknown, field: string, required: boolean): number {
  if (value === undefined && !required) return 0
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new NityaSevaValidationError(`${field} must be a non-negative number.`)
  }

  return value
}

function readBoolean(value: unknown, field: string): boolean {
  if (value === undefined) return false
  if (typeof value !== 'boolean') {
    throw new NityaSevaValidationError(`${field} must be Yes or No.`)
  }

  return value
}

function readSevaNumber(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 999999) {
    throw new NityaSevaValidationError('Seva Number must be a whole number from 1 to 999999.')
  }

  return value
}

export function parseNityaSeva(value: unknown): NityaSevaDetails {
  const input = asRecord(value)

  return {
    sevaNumber: readSevaNumber(input.sevaNumber),
    deityId: requiredText(input.deityId, 'Deity', 120),
    sevaName: requiredText(input.sevaName, 'Seva Name', 120),
    amount: readAmount(input.amount, 'Amount', true),
    tokenPrefix: optionalText(input.tokenPrefix, 'Token Prefix', 40),
    bhatSevaPayment: readAmount(input.bhatSevaPayment, 'Bhat Seva Payment', false),
    actualExpense: readAmount(input.actualExpense, 'Actual Expense', false),
    sevaToGod: readAmount(input.sevaToGod, 'Seva to GOD', false),
    minimumAmount: readAmount(input.minimumAmount, 'Minimum Amount', false),
    ledgerName: optionalText(input.ledgerName, 'Ledger Name', 120),
    isAmountEditable: readBoolean(input.isAmountEditable, 'Is Amount Editable'),
    requireSevedarDetails: readBoolean(input.requireSevedarDetails, 'Require Sevedar Details'),
    disableSevaDate: readBoolean(input.disableSevaDate, 'Disable Seva Date'),
    isCapping: readBoolean(input.isCapping, 'Is Capping'),
    linkWithInventory: readBoolean(input.linkWithInventory, 'Link With Inventory'),
  }
}
