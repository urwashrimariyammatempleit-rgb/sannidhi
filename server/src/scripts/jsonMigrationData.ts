import { realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'

export const jsonFiles = [
  'banks.json',
  'coupon-groups.json',
  'coupon-transactions.json',
  'coupons.json',
  'deities.json',
  'donation-transactions.json',
  'donation-types.json',
  'hall-bookings.json',
  'hall-charges.json',
  'hall-floors.json',
  'hall-halls.json',
  'miscellaneous-receipt-items.json',
  'miscellaneous-receipts.json',
  'nitya-seva-bookings.json',
  'nitya-seva-token-counters.json',
  'nitya-sevas.json',
  'receipt-sequences.json',
  'sales-items.json',
  'sales-transactions.json',
  'sevedars.json',
  'shashwatha-seva-bookings.json',
  'shashwatha-sevas.json',
  'user-permissions.json',
  'users.json',
] as const

export type JsonMigrationFile = (typeof jsonFiles)[number]
export type JsonRecord = Record<string, unknown>
export type JsonMigrationSource = Map<JsonMigrationFile, unknown>

export function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function requiredString(record: JsonRecord, key: string, file: string): string {
  const value = record[key]
  if (typeof value !== 'string') {
    throw new Error(`${file} has an invalid ${key} field.`)
  }
  return value
}

export function requiredNumber(record: JsonRecord, key: string, file: string): number {
  const value = record[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${file} has an invalid ${key} field.`)
  }
  return value
}

export function optionalNumber(record: JsonRecord, key: string, fallback = 0): number {
  const value = record[key]
  if (value === undefined || value === null) return fallback
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`A migration record has an invalid ${key} field.`)
  }
  return value
}

export function optionalString(record: JsonRecord, key: string): string | undefined {
  const value = record[key]
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') {
    throw new Error(`A migration record has an invalid ${key} field.`)
  }
  return value
}

export function requiredArray(value: unknown, file: string): JsonRecord[] {
  if (!Array.isArray(value) || !value.every(isRecord)) {
    throw new Error(`${file} must contain an array of objects.`)
  }
  return value
}

export function asPaise(value: number, fieldName: string): number {
  const paise = Math.round(value * 100)
  if (!Number.isSafeInteger(paise) || Math.abs(value * 100 - paise) > 1e-7) {
    throw new Error(`A migration record has an invalid ${fieldName} amount.`)
  }
  return paise
}

export function decimalRupees(paise: number): string {
  if (!Number.isSafeInteger(paise)) throw new Error('A migration amount is out of range.')
  return `${Math.trunc(paise / 100)}.${String(Math.abs(paise % 100)).padStart(2, '0')}`
}

export async function resolveJsonMigrationSource(input: string | undefined): Promise<string> {
  if (!input?.trim()) {
    throw new Error('Pass an explicit copied-data directory with --source-dir <path>.')
  }
  if (!isAbsolute(input)) {
    throw new Error('The copied-data directory must be an absolute path.')
  }
  const candidate = resolve(input)
  const source = await realpath(candidate)
  const repositoryData = await realpath(resolve(process.cwd(), 'data')).catch(() => undefined)
  if (repositoryData) {
    const pathFromData = relative(repositoryData, source)
    if (
      pathFromData === '' ||
      (!isAbsolute(pathFromData) && pathFromData !== '..' && !pathFromData.startsWith(`..${sep}`))
    ) {
      throw new Error('The migration source cannot be the live server/data directory or a subdirectory.')
    }
  }
  return source
}

export function summarizeSource(source: JsonMigrationSource): {
  files: number
  records: Record<string, number>
  totalsPaise: Record<string, number>
} {
  const arrayCounts: Record<string, number> = {}
  for (const name of jsonFiles) {
    const data = source.get(name)
    if (name === 'receipt-sequences.json' || name === 'nitya-seva-token-counters.json') {
      if (!isRecord(data)) throw new Error(`${name} must contain an object.`)
      continue
    }
    arrayCounts[name] = requiredArray(data, name).length
  }

  const totalsPaise: Record<string, number> = {}
  const totalFields: Array<[JsonMigrationFile, string, string]> = [
    ['coupon-transactions.json', 'totalAmountRupees', 'couponTransactions'],
    ['nitya-seva-bookings.json', 'totalAmountRupees', 'nityaSevaBookings'],
    ['shashwatha-seva-bookings.json', 'totalAmountRupees', 'shashwathaSevaBookings'],
    ['donation-transactions.json', 'totalAmountRupees', 'donationBookings'],
    ['miscellaneous-receipts.json', 'totalAmountRupees', 'miscellaneousReceipts'],
    ['sales-transactions.json', 'totalAmountRupees', 'salesTransactions'],
    ['hall-bookings.json', 'totalAmountRupees', 'hallBookings'],
  ]
  for (const [file, field, label] of totalFields) {
    const records = requiredArray(source.get(file), file)
    totalsPaise[label] = records.reduce(
      (sum, record) => sum + asPaise(requiredNumber(record, field, file), field),
      0,
    )
  }

  return { files: jsonFiles.length, records: arrayCounts, totalsPaise }
}
