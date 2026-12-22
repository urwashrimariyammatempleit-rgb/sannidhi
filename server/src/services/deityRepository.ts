import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Deity, DeityUpdate, NewDeity } from '../models/deity.js'
import { isDeityUsedByNityaSeva } from './nityaSevaRepository.js'
import { isDeityUsedByShashwathaSeva } from './shashwathaSevaRepository.js'
import { isDeityUsedByNityaSevaBooking } from './nityaSevaBookingReferences.js'
import { serializeMasterWrite } from './masterWriteQueue.js'

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const deitiesFilePath = resolve(repositoryDirectory, '../../data/deities.json')

export class DeityNotFoundError extends Error {
  constructor() {
    super('Deity not found.')
    this.name = 'DeityNotFoundError'
  }
}

export class DeityInUseError extends Error {
  constructor() {
    super(
      'This deity cannot be deleted because seva master or booking records are linked to it.',
    )
    this.name = 'DeityInUseError'
  }
}

export class DeityDuplicateNameError extends Error {
  constructor() {
    super('A deity with this name already exists.')
    this.name = 'DeityDuplicateNameError'
  }
}

function isDeity(value: unknown): value is Deity {
  if (typeof value !== 'object' || value === null) return false

  const deity = value as Record<string, unknown>
  return (
    typeof deity.id === 'string' &&
    typeof deity.name === 'string' &&
    typeof deity.createdAt === 'string' &&
    typeof deity.updatedAt === 'string'
  )
}

async function readDeities(): Promise<Deity[]> {
  let contents: string
  try {
    contents = await readFile(deitiesFilePath, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }

  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed) || !parsed.every(isDeity)) {
    throw new Error('The local deities data file has an invalid format.')
  }

  return parsed
}

async function writeDeities(deities: Deity[]): Promise<void> {
  await mkdir(dirname(deitiesFilePath), { recursive: true })
  const temporaryPath = `${deitiesFilePath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(deities, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  })
  await rename(temporaryPath, deitiesFilePath)
}

function nameKey(name: string): string {
  return name.normalize('NFC').trim().toLocaleLowerCase('en-US')
}

function assertUniqueName(deities: Deity[], name: string, exceptId?: string): void {
  if (
    deities.some(
      (deity) => deity.id !== exceptId && nameKey(deity.name) === nameKey(name),
    )
  ) {
    throw new DeityDuplicateNameError()
  }
}

export function listDeities(): Promise<Deity[]> {
  return readDeities().then((deities) =>
    deities.sort((left, right) => left.name.localeCompare(right.name)),
  )
}

export async function getDeityById(id: string): Promise<Deity | undefined> {
  const deities = await readDeities()
  return deities.find((deity) => deity.id === id)
}

export function addDeity(input: NewDeity): Promise<Deity> {
  return serializeMasterWrite(async () => {
    const deities = await readDeities()
    assertUniqueName(deities, input.name)

    const now = new Date().toISOString()
    const deity: Deity = {
      id: randomUUID(),
      ...input,
      createdAt: now,
      updatedAt: now,
    }
    await writeDeities([...deities, deity])
    return deity
  })
}

export function editDeity(id: string, update: DeityUpdate): Promise<Deity> {
  return serializeMasterWrite(async () => {
    const deities = await readDeities()
    const index = deities.findIndex((deity) => deity.id === id)
    if (index === -1) throw new DeityNotFoundError()
    assertUniqueName(deities, update.name, id)

    const updatedDeity: Deity = {
      ...deities[index],
      ...update,
      updatedAt: new Date().toISOString(),
    }
    deities[index] = updatedDeity
    await writeDeities(deities)
    return updatedDeity
  })
}

export function removeDeity(id: string): Promise<void> {
  return serializeMasterWrite(async () => {
    if (
      (await isDeityUsedByNityaSeva(id)) ||
      (await isDeityUsedByShashwathaSeva(id)) ||
      (await isDeityUsedByNityaSevaBooking(id))
    ) {
      throw new DeityInUseError()
    }

    const deities = await readDeities()
    const index = deities.findIndex((deity) => deity.id === id)
    if (index === -1) throw new DeityNotFoundError()

    deities.splice(index, 1)
    await writeDeities(deities)
  })
}
