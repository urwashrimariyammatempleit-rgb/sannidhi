import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { NityaSeva, NityaSevaDetails } from '../models/nityaSeva.js'
import { serializeMasterWrite } from './masterWriteQueue.js'
import { isNityaSevaInBooking } from './nityaSevaBookingReferences.js'
import { resetStoredNityaSevaTokenCounter } from './nityaSevaTokenCounterRepository.js'

export class NityaSevaInUseError extends Error {
  constructor() {
    super('This Nitya Seva cannot be deleted because booking records are linked to it.')
    this.name = 'NityaSevaInUseError'
  }
}

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const nityaSevasFilePath = resolve(repositoryDirectory, '../../data/nitya-sevas.json')

export class NityaSevaNotFoundError extends Error {
  constructor() {
    super('Nitya Seva record not found.')
    this.name = 'NityaSevaNotFoundError'
  }
}

export class NityaSevaDeityNotFoundError extends Error {
  constructor() {
    super('The selected deity does not exist.')
    this.name = 'NityaSevaDeityNotFoundError'
  }
}

export class NityaSevaIntegrityError extends Error {
  constructor() {
    super('A Nitya Seva record references a deity that no longer exists.')
    this.name = 'NityaSevaIntegrityError'
  }
}

export class NityaSevaDuplicateNumberError extends Error {
  constructor(sevaNumber: number) {
    super(`Seva Number ${sevaNumber} is already assigned to another Nitya Seva.`)
    this.name = 'NityaSevaDuplicateNumberError'
  }
}

function assertNumberAvailable(records: NityaSeva[], sevaNumber: number, ownId?: string): void {
  if (records.some((record) => record.id !== ownId && record.sevaNumber === sevaNumber)) {
    throw new NityaSevaDuplicateNumberError(sevaNumber)
  }
}

function isNityaSeva(value: unknown): value is NityaSeva {
  if (typeof value !== 'object' || value === null) return false

  const record = value as Record<string, unknown>
  return (
    (record.sevaNumber === undefined ||
      (typeof record.sevaNumber === 'number' && Number.isSafeInteger(record.sevaNumber) && record.sevaNumber > 0)) &&
    typeof record.id === 'string' &&
    typeof record.deityId === 'string' &&
    typeof record.sevaName === 'string' &&
    typeof record.amount === 'number' &&
    typeof record.tokenPrefix === 'string' &&
    typeof record.bhatSevaPayment === 'number' &&
    typeof record.actualExpense === 'number' &&
    typeof record.sevaToGod === 'number' &&
    typeof record.minimumAmount === 'number' &&
    typeof record.ledgerName === 'string' &&
    typeof record.isAmountEditable === 'boolean' &&
    typeof record.requireSevedarDetails === 'boolean' &&
    typeof record.disableSevaDate === 'boolean' &&
    typeof record.isCapping === 'boolean' &&
    typeof record.linkWithInventory === 'boolean' &&
    typeof record.createdAt === 'string' &&
    typeof record.updatedAt === 'string'
  )
}

async function readNityaSevas(): Promise<NityaSeva[]> {
  let contents: string
  try {
    contents = await readFile(nityaSevasFilePath, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }

  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed) || !parsed.every(isNityaSeva)) {
    throw new Error('The local Nitya Seva data file has an invalid format.')
  }

  return parsed
}

async function writeNityaSevas(records: NityaSeva[]): Promise<void> {
  await mkdir(dirname(nityaSevasFilePath), { recursive: true })
  const temporaryPath = `${nityaSevasFilePath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(records, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  })
  await rename(temporaryPath, nityaSevasFilePath)
}

export function listNityaSevas(): Promise<NityaSeva[]> {
  return readNityaSevas().then((records) =>
    records.sort(
      (left, right) =>
        (left.sevaNumber ?? Number.MAX_SAFE_INTEGER) - (right.sevaNumber ?? Number.MAX_SAFE_INTEGER) ||
        left.sevaName.localeCompare(right.sevaName),
    ),
  )
}

export function isDeityUsedByNityaSeva(deityId: string): Promise<boolean> {
  return readNityaSevas().then((records) =>
    records.some((record) => record.deityId === deityId),
  )
}

export function addNityaSeva(
  input: NityaSevaDetails,
  deityExists: (deityId: string) => Promise<boolean>,
): Promise<NityaSeva> {
  return serializeMasterWrite(async () => {
    if (!(await deityExists(input.deityId))) throw new NityaSevaDeityNotFoundError()

    const records = await readNityaSevas()
    assertNumberAvailable(records, input.sevaNumber)
    const now = new Date().toISOString()
    const record: NityaSeva = {
      id: randomUUID(),
      ...input,
      createdAt: now,
      updatedAt: now,
    }
    await writeNityaSevas([...records, record])
    return record
  })
}

export function editNityaSeva(
  id: string,
  update: NityaSevaDetails,
  deityExists: (deityId: string) => Promise<boolean>,
): Promise<NityaSeva> {
  return serializeMasterWrite(async () => {
    const records = await readNityaSevas()
    const index = records.findIndex((record) => record.id === id)
    if (index === -1) throw new NityaSevaNotFoundError()
    if (!(await deityExists(update.deityId))) throw new NityaSevaDeityNotFoundError()
    assertNumberAvailable(records, update.sevaNumber, id)

    const updatedRecord: NityaSeva = {
      ...records[index],
      ...update,
      updatedAt: new Date().toISOString(),
    }
    records[index] = updatedRecord
    await writeNityaSevas(records)
    return updatedRecord
  })
}

export function removeNityaSeva(id: string): Promise<void> {
  return serializeMasterWrite(async () => {
    if (await isNityaSevaInBooking(id)) throw new NityaSevaInUseError()

    const records = await readNityaSevas()
    const index = records.findIndex((record) => record.id === id)
    if (index === -1) throw new NityaSevaNotFoundError()

    records.splice(index, 1)
    await writeNityaSevas(records)
  })
}

export function resetNityaSevaTokenCounter(id: string): Promise<void> {
  return serializeMasterWrite(async () => {
    const records = await readNityaSevas()
    if (!records.some((record) => record.id === id)) throw new NityaSevaNotFoundError()
    await resetStoredNityaSevaTokenCounter(id)
  })
}
