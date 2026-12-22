import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type {
  ShashwathaSeva,
  ShashwathaSevaDetails,
} from '../models/shashwathaSeva.js'
import { serializeMasterWrite } from './masterWriteQueue.js'
import { isShashwathaSevaUsedInBooking } from './shashwathaSevaBookingReferences.js'

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const shashwathaSevasFilePath = resolve(
  repositoryDirectory,
  '../../data/shashwatha-sevas.json',
)

export class ShashwathaSevaNotFoundError extends Error {
  constructor() {
    super('Shashwatha Seva record not found.')
    this.name = 'ShashwathaSevaNotFoundError'
  }
}

export class ShashwathaSevaDeityNotFoundError extends Error {
  constructor() {
    super('The selected deity does not exist.')
    this.name = 'ShashwathaSevaDeityNotFoundError'
  }
}

export class ShashwathaSevaIntegrityError extends Error {
  constructor() {
    super('A Shashwatha Seva record references a deity that no longer exists.')
    this.name = 'ShashwathaSevaIntegrityError'
  }
}

export class ShashwathaSevaInUseError extends Error {
  constructor() {
    super('This Shashwatha Seva cannot be deleted because it has booking history.')
    this.name = 'ShashwathaSevaInUseError'
  }
}

function isShashwathaSeva(value: unknown): value is ShashwathaSeva {
  if (typeof value !== 'object' || value === null) return false

  const record = value as Record<string, unknown>
  return (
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

async function readShashwathaSevas(): Promise<ShashwathaSeva[]> {
  let contents: string
  try {
    contents = await readFile(shashwathaSevasFilePath, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }

  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed) || !parsed.every(isShashwathaSeva)) {
    throw new Error('The local Shashwatha Seva data file has an invalid format.')
  }

  return parsed
}

async function writeShashwathaSevas(records: ShashwathaSeva[]): Promise<void> {
  await mkdir(dirname(shashwathaSevasFilePath), { recursive: true })
  const temporaryPath = `${shashwathaSevasFilePath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(records, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  })
  await rename(temporaryPath, shashwathaSevasFilePath)
}

export function listShashwathaSevas(): Promise<ShashwathaSeva[]> {
  return readShashwathaSevas().then((records) =>
    records.sort((left, right) => left.sevaName.localeCompare(right.sevaName)),
  )
}

export function isDeityUsedByShashwathaSeva(deityId: string): Promise<boolean> {
  return readShashwathaSevas().then((records) =>
    records.some((record) => record.deityId === deityId),
  )
}

export function addShashwathaSeva(
  input: ShashwathaSevaDetails,
  deityExists: (deityId: string) => Promise<boolean>,
): Promise<ShashwathaSeva> {
  return serializeMasterWrite(async () => {
    if (!(await deityExists(input.deityId))) throw new ShashwathaSevaDeityNotFoundError()

    const records = await readShashwathaSevas()
    const now = new Date().toISOString()
    const record: ShashwathaSeva = {
      id: randomUUID(),
      ...input,
      createdAt: now,
      updatedAt: now,
    }
    await writeShashwathaSevas([...records, record])
    return record
  })
}

export function editShashwathaSeva(
  id: string,
  update: ShashwathaSevaDetails,
  deityExists: (deityId: string) => Promise<boolean>,
): Promise<ShashwathaSeva> {
  return serializeMasterWrite(async () => {
    const records = await readShashwathaSevas()
    const index = records.findIndex((record) => record.id === id)
    if (index === -1) throw new ShashwathaSevaNotFoundError()
    if (!(await deityExists(update.deityId))) throw new ShashwathaSevaDeityNotFoundError()

    const updatedRecord: ShashwathaSeva = {
      ...records[index],
      ...update,
      updatedAt: new Date().toISOString(),
    }
    records[index] = updatedRecord
    await writeShashwathaSevas(records)
    return updatedRecord
  })
}

export function removeShashwathaSeva(id: string): Promise<void> {
  return serializeMasterWrite(async () => {
    const records = await readShashwathaSevas()
    const index = records.findIndex((record) => record.id === id)
    if (index === -1) throw new ShashwathaSevaNotFoundError()
    if (await isShashwathaSevaUsedInBooking(id)) {
      throw new ShashwathaSevaInUseError()
    }

    records.splice(index, 1)
    await writeShashwathaSevas(records)
  })
}
