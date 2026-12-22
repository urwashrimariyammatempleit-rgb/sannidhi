import type { DonationTypeDetails } from '../models/donationType.js'

export class DonationTypeValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DonationTypeValidationError'
  }
}

const allowedFields = new Set([
  'donationType',
  'amount',
  'isCorpusFund',
  'ledgerName',
  'linkWithInventory',
])

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new DonationTypeValidationError('A Donation Type object is required.')
  }

  const input = value as Record<string, unknown>
  if (Object.keys(input).some((key) => !allowedFields.has(key))) {
    throw new DonationTypeValidationError('Donation Type contains an unsupported field.')
  }
  return input
}

function requiredText(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== 'string') {
    throw new DonationTypeValidationError(`${field} is required.`)
  }
  const text = value.trim().normalize('NFC')
  if (!text || text.length > maxLength) {
    throw new DonationTypeValidationError(
      `${field} must contain 1 to ${maxLength} characters.`,
    )
  }
  return text
}

function optionalText(value: unknown, field: string, maxLength: number): string {
  if (value === undefined) return ''
  if (typeof value !== 'string') {
    throw new DonationTypeValidationError(`${field} must be text.`)
  }
  const text = value.trim().normalize('NFC')
  if (text.length > maxLength) {
    throw new DonationTypeValidationError(`${field} cannot exceed ${maxLength} characters.`)
  }
  return text
}

function readAmount(value: unknown): number {
  if (value === undefined) return 0
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new DonationTypeValidationError('Donation Amount must be a non-negative number.')
  }
  return value
}

function readBoolean(value: unknown, field: string): boolean {
  if (value === undefined) return false
  if (typeof value !== 'boolean') {
    throw new DonationTypeValidationError(`${field} must be Yes or No.`)
  }
  return value
}

export function parseDonationType(value: unknown): DonationTypeDetails {
  const input = asRecord(value)
  return {
    donationType: requiredText(input.donationType, 'Donation Type', 120),
    amount: readAmount(input.amount),
    isCorpusFund: readBoolean(input.isCorpusFund, 'Is Corpus Fund'),
    ledgerName: optionalText(input.ledgerName, 'Ledger Name', 120),
    linkWithInventory: readBoolean(input.linkWithInventory, 'Link With Inventory'),
  }
}
