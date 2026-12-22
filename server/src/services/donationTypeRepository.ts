import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { DonationType, DonationTypeDetails } from '../models/donationType.js'
import { serializeMasterWrite } from './masterWriteQueue.js'

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const donationTypesFilePath = resolve(repositoryDirectory, '../../data/donation-types.json')
const donationTransactionsFilePath = resolve(
  repositoryDirectory,
  '../../data/donation-transactions.json',
)

type StoredDonationType = DonationType & {
  tokenPrefix?: string
  tokenPrefixHistory?: string[]
}

export class DonationTypeNotFoundError extends Error {
  constructor() {
    super('Donation Type record not found.')
    this.name = 'DonationTypeNotFoundError'
  }
}

export class DonationTypeDuplicateNameError extends Error {
  constructor() {
    super('A Donation Type with this name already exists.')
    this.name = 'DonationTypeDuplicateNameError'
  }
}

export class DonationTypeInUseError extends Error {
  constructor() {
    super('This Donation Type cannot be deleted because donation transactions are linked to it.')
    this.name = 'DonationTypeInUseError'
  }
}

function isDonationType(value: unknown): value is StoredDonationType {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    typeof record.donationType === 'string' &&
    (record.tokenPrefix === undefined || typeof record.tokenPrefix === 'string') &&
    (record.tokenPrefixHistory === undefined ||
      (Array.isArray(record.tokenPrefixHistory) &&
        record.tokenPrefixHistory.every((prefix) => typeof prefix === 'string'))) &&
    typeof record.amount === 'number' &&
    typeof record.isCorpusFund === 'boolean' &&
    typeof record.ledgerName === 'string' &&
    typeof record.linkWithInventory === 'boolean' &&
    typeof record.createdAt === 'string' &&
    typeof record.updatedAt === 'string'
  )
}

async function readDonationTypes(): Promise<StoredDonationType[]> {
  let contents: string
  try {
    contents = await readFile(donationTypesFilePath, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }

  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed) || !parsed.every(isDonationType)) {
    throw new Error('The local Donation Type data file has an invalid format.')
  }
  return parsed
}

async function writeDonationTypes(records: StoredDonationType[]): Promise<void> {
  await mkdir(dirname(donationTypesFilePath), { recursive: true })
  const temporaryPath = `${donationTypesFilePath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(records, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  })
  await rename(temporaryPath, donationTypesFilePath)
}

function nameKey(name: string): string {
  return name.normalize('NFC').trim().toLocaleLowerCase('en-US')
}

function toPublicDonationType(record: StoredDonationType): DonationType {
  const { tokenPrefix: _tokenPrefix, tokenPrefixHistory: _tokenPrefixHistory, ...publicRecord } = record
  return publicRecord
}

function transactionReferencesType(transaction: unknown, id: string): boolean {
  if (typeof transaction !== 'object' || transaction === null) return false
  const record = transaction as Record<string, unknown>
  if (record.donationTypeId === id) return true
  return (
    Array.isArray(record.items) &&
    record.items.some(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        'donationTypeId' in item &&
        item.donationTypeId === id,
    )
  )
}

async function isDonationTypeInUse(id: string): Promise<boolean> {
  let contents: string
  try {
    contents = await readFile(donationTransactionsFilePath, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false
    throw error
  }

  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed)) {
    throw new Error('The local Donation Transaction data file has an invalid format.')
  }
  return parsed.some((transaction) => transactionReferencesType(transaction, id))
}

export function listDonationTypes(): Promise<DonationType[]> {
  return readDonationTypes().then((records) =>
    records
      .sort((left, right) => left.donationType.localeCompare(right.donationType))
      .map(toPublicDonationType),
  )
}

export function addDonationType(input: DonationTypeDetails): Promise<DonationType> {
  return serializeMasterWrite(async () => {
    const records = await readDonationTypes()
    if (records.some((record) => nameKey(record.donationType) === nameKey(input.donationType))) {
      throw new DonationTypeDuplicateNameError()
    }
    const now = new Date().toISOString()
    const record: StoredDonationType = {
      id: randomUUID(),
      ...input,
      createdAt: now,
      updatedAt: now,
    }
    await writeDonationTypes([...records, record])
    return toPublicDonationType(record)
  })
}

export function editDonationType(
  id: string,
  update: DonationTypeDetails,
): Promise<DonationType> {
  return serializeMasterWrite(async () => {
    const records = await readDonationTypes()
    const index = records.findIndex((record) => record.id === id)
    if (index === -1) throw new DonationTypeNotFoundError()
    if (
      records.some(
        (record) =>
          record.id !== id && nameKey(record.donationType) === nameKey(update.donationType),
      )
    ) {
      throw new DonationTypeDuplicateNameError()
    }

    const {
      tokenPrefix: _tokenPrefix,
      tokenPrefixHistory: _tokenPrefixHistory,
      ...recordWithoutLegacyTokens
    } = records[index]
    const updatedRecord: StoredDonationType = {
      ...recordWithoutLegacyTokens,
      ...update,
      updatedAt: new Date().toISOString(),
    }
    records[index] = updatedRecord
    await writeDonationTypes(records)
    return toPublicDonationType(updatedRecord)
  })
}

export function removeDonationType(id: string): Promise<void> {
  return serializeMasterWrite(async () => {
    const records = await readDonationTypes()
    const index = records.findIndex((record) => record.id === id)
    if (index === -1) throw new DonationTypeNotFoundError()
    if (await isDonationTypeInUse(id)) throw new DonationTypeInUseError()

    records.splice(index, 1)
    await writeDonationTypes(records)
  })
}
