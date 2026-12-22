import type { NamedMasterInput } from '../models/namedMaster.js'

export class NamedMasterValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NamedMasterValidationError'
  }
}

export function parseNamedMasterInput(
  value: unknown,
  masterLabel: string,
): NamedMasterInput {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new NamedMasterValidationError(`A ${masterLabel} entry is required.`)
  }

  const input = value as Record<string, unknown>
  if (Object.keys(input).some((key) => key !== 'name')) {
    throw new NamedMasterValidationError(`${masterLabel} contains an unsupported field.`)
  }
  if (typeof input.name !== 'string') {
    throw new NamedMasterValidationError('Name is required.')
  }

  const name = input.name.trim().normalize('NFC')
  if (!name || name.length > 120) {
    throw new NamedMasterValidationError('Name must contain 1 to 120 characters.')
  }

  return { name }
}
