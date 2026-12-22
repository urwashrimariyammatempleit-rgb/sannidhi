import type { DeityUpdate, NewDeity } from '../models/deity.js'

export class DeityValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DeityValidationError'
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new DeityValidationError('A deity object is required.')
  }

  return value as Record<string, unknown>
}

function readName(value: unknown): string {
  if (typeof value !== 'string') {
    throw new DeityValidationError('Deity name must contain 1 to 120 characters.')
  }

  const name = value.trim().normalize('NFC')
  if (!name || name.length > 120) {
    throw new DeityValidationError('Deity name must contain 1 to 120 characters.')
  }

  return name
}

export function parseNewDeity(value: unknown): NewDeity {
  const input = asRecord(value)
  if (Object.keys(input).some((key) => key !== 'name')) {
    throw new DeityValidationError('Deity contains an unsupported field.')
  }

  return { name: readName(input.name) }
}

export function parseDeityUpdate(value: unknown): DeityUpdate {
  const input = asRecord(value)
  if (Object.keys(input).length !== 1 || Object.keys(input)[0] !== 'name') {
    throw new DeityValidationError('Provide a valid deity name to update.')
  }

  return { name: readName(input.name) }
}
