import type { NewSevedar } from '../models/sevedar.js'

export class SevedarValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SevedarValidationError'
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new SevedarValidationError('A Sevedar record is required.')
  }

  const record = value as Record<string, unknown>
  const allowedFields = new Set([
    'firstName',
    'lastName',
    'primaryMobile',
    'address',
  ])
  if (Object.keys(record).some((key) => !allowedFields.has(key))) {
    throw new SevedarValidationError('Sevedar contains an unsupported field.')
  }

  return record
}

function readName(value: unknown, field: string, required: boolean): string {
  if (value === undefined && !required) return ''
  if (typeof value !== 'string') {
    throw new SevedarValidationError(`${field} must be text.`)
  }

  const name = value.trim().normalize('NFC')
  if ((!name && required) || name.length > 120) {
    throw new SevedarValidationError(
      required ? `${field} is required.` : `${field} cannot exceed 120 characters.`,
    )
  }

  return name
}

function readAddress(value: unknown): string {
  if (typeof value !== 'string') {
    throw new SevedarValidationError('Address must be text.')
  }

  const address = value.trim().normalize('NFC')
  if (!address) {
    throw new SevedarValidationError('Address is required.')
  }
  if (address.length > 500) {
    throw new SevedarValidationError('Address cannot exceed 500 characters.')
  }

  return address
}

export function parseNewSevedar(value: unknown): NewSevedar {
  const input = asRecord(value)
  const primaryMobile =
    typeof input.primaryMobile === 'string' ? input.primaryMobile.trim() : ''

  if (!/^\d{10}$/.test(primaryMobile)) {
    throw new SevedarValidationError('Primary Mobile must contain exactly 10 digits.')
  }

  return {
    firstName: readName(input.firstName, 'First Name', true),
    lastName: readName(input.lastName, 'Last Name', true),
    primaryMobile,
    address: readAddress(input.address),
  }
}
