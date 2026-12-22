import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { NewSevedar, Sevedar } from '../models/sevedar.js'
import { serializeMasterWrite } from './masterWriteQueue.js'

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const sevedarsFilePath = resolve(repositoryDirectory, '../../data/sevedars.json')

export class SevedarNotFoundError extends Error {
  constructor() {
    super('Sevedar record not found.')
    this.name = 'SevedarNotFoundError'
  }
}

export class SevedarInUseError extends Error {
  constructor() {
    super('This member has booking records and cannot be deleted.')
    this.name = 'SevedarInUseError'
  }
}

const bookingFilePaths = [
  resolve(repositoryDirectory, '../../data/nitya-seva-bookings.json'),
  resolve(repositoryDirectory, '../../data/shashwatha-seva-bookings.json'),
  resolve(repositoryDirectory, '../../data/donation-transactions.json'),
]

async function hasBookings(sevedarId: string): Promise<boolean> {
  for (const filePath of bookingFilePaths) {
    let contents: string
    try {
      contents = await readFile(filePath, 'utf8')
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') continue
      throw error
    }
    const parsed: unknown = JSON.parse(contents)
    if (
      Array.isArray(parsed) &&
      parsed.some(
        (record) =>
          typeof record === 'object' &&
          record !== null &&
          (record as { sevedarId?: unknown }).sevedarId === sevedarId,
      )
    ) {
      return true
    }
  }
  return false
}

function isSevedar(value: unknown): value is Sevedar {
  if (typeof value !== 'object' || value === null) return false

  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    typeof record.firstName === 'string' &&
    typeof record.lastName === 'string' &&
    typeof record.primaryMobile === 'string' &&
    typeof record.address === 'string' &&
    typeof record.panCardNumber === 'string' &&
    typeof record.familyCode === 'string' &&
    typeof record.createdAt === 'string' &&
    typeof record.updatedAt === 'string'
  )
}

async function readSevedars(filePath = sevedarsFilePath): Promise<Sevedar[]> {
  let contents: string
  try {
    contents = await readFile(filePath, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }

  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed) || !parsed.every(isSevedar)) {
    throw new Error('The local Sevedar data file has an invalid format.')
  }

  return parsed
}

async function writeSevedars(
  sevedars: Sevedar[],
  filePath = sevedarsFilePath,
): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(sevedars, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  })
  await rename(temporaryPath, filePath)
}

function normalizeSearch(value: string): string {
  return value.trim().normalize('NFC').toLocaleLowerCase('en-US')
}

export function listSevedars(searchText = ''): Promise<Sevedar[]> {
  const search = normalizeSearch(searchText)
  return readSevedars().then((sevedars) => filterSevedars(sevedars, search))
}

function filterSevedars(sevedars: Sevedar[], search: string): Sevedar[] {
  return sevedars
      .filter((sevedar) => {
        if (!search) return true
        return [
          sevedar.firstName,
          sevedar.lastName,
          `${sevedar.firstName} ${sevedar.lastName}`,
          sevedar.primaryMobile,
          sevedar.address,
        ].some((value) => normalizeSearch(value).includes(search))
      })
      .sort((left, right) =>
        `${left.firstName} ${left.lastName}`.localeCompare(
          `${right.firstName} ${right.lastName}`,
        ),
      )
}

export async function getSevedarById(id: string): Promise<Sevedar | undefined> {
  const sevedars = await readSevedars()
  return sevedars.find((sevedar) => sevedar.id === id)
}

export function deleteSevedar(id: string): Promise<void> {
  return serializeMasterWrite(async () => {
    const sevedars = await readSevedars()
    if (!sevedars.some((sevedar) => sevedar.id === id)) throw new SevedarNotFoundError()
    if (await hasBookings(id)) throw new SevedarInUseError()
    await writeSevedars(sevedars.filter((sevedar) => sevedar.id !== id))
  })
}

export function createSevedarRepository(filePath: string) {
  return {
    listSevedars(searchText = ''): Promise<Sevedar[]> {
      return readSevedars(filePath).then((sevedars) =>
        filterSevedars(sevedars, normalizeSearch(searchText)),
      )
    },
    updateSevedar(id: string, input: NewSevedar): Promise<Sevedar> {
      return serializeMasterWrite(async () => {
        const sevedars = await readSevedars(filePath)
        const index = sevedars.findIndex((sevedar) => sevedar.id === id)
        if (index === -1) throw new SevedarNotFoundError()

        const updated: Sevedar = {
          ...sevedars[index],
          ...input,
          updatedAt: new Date().toISOString(),
        }
        sevedars[index] = updated
        await writeSevedars(sevedars, filePath)
        return updated
      })
    },
    addSevedar(input: NewSevedar): Promise<Sevedar> {
      return serializeMasterWrite(async () => {
        const sevedars = await readSevedars(filePath)
        const now = new Date().toISOString()
        const sevedar: Sevedar = {
          id: randomUUID(),
          ...input,
          panCardNumber: '',
          familyCode: '',
          createdAt: now,
          updatedAt: now,
        }
        await writeSevedars([...sevedars, sevedar], filePath)
        return sevedar
      })
    },
  }
}

const sevedarRepository = createSevedarRepository(sevedarsFilePath)
export const addSevedar = sevedarRepository.addSevedar
export const updateSevedar = sevedarRepository.updateSevedar
