import type { ShashwathaSevaDetails } from '../models/shashwathaSeva.js'

export class ShashwathaSevaValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ShashwathaSevaValidationError'
  }
}

const allowedFields = new Set([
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
    throw new ShashwathaSevaValidationError('A Shashwatha Seva object is required.')
  }

  const input = value as Record<string, unknown>
  if (Object.keys(input).some((key) => !allowedFields.has(key))) {
    throw new ShashwathaSevaValidationError(
      'Shashwatha Seva contains an unsupported field.',
    )
  }

  return input
}

function requiredText(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== 'string') {
    throw new ShashwathaSevaValidationError(`${field} is required.`)
  }

  const text = value.trim().normalize('NFC')
  if (!text || text.length > maxLength) {
    throw new ShashwathaSevaValidationError(
      `${field} must contain 1 to ${maxLength} characters.`,
    )
  }

  return text
}

function optionalText(value: unknown, field: string, maxLength: number): string {
  if (value === undefined) return ''
  if (typeof value !== 'string') {
    throw new ShashwathaSevaValidationError(`${field} must be text.`)
  }

  const text = value.trim().normalize('NFC')
  if (text.length > maxLength) {
    throw new ShashwathaSevaValidationError(`${field} cannot exceed ${maxLength} characters.`)
  }

  return text
}

function readAmount(value: unknown, field: string, required: boolean): number {
  if (value === undefined && !required) return 0
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new ShashwathaSevaValidationError(`${field} must be a non-negative number.`)
  }

  return value
}

function readBoolean(value: unknown, field: string): boolean {
  if (value === undefined) return false
  if (typeof value !== 'boolean') {
    throw new ShashwathaSevaValidationError(`${field} must be Yes or No.`)
  }

  return value
}

export function parseShashwathaSeva(value: unknown): ShashwathaSevaDetails {
  const input = asRecord(value)

  return {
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
