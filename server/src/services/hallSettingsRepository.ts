import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type {
  Hall,
  HallCharge,
  HallFloor,
  NewHall,
  NewHallCharge,
  NewHallFloor,
} from '../models/hallSettings.js'
import { serializeMasterWrite } from './masterWriteQueue.js'

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const dataDirectory = resolve(repositoryDirectory, '../../data')
const floorsPath = resolve(dataDirectory, 'hall-floors.json')
const hallsPath = resolve(dataDirectory, 'hall-halls.json')
const chargesPath = resolve(dataDirectory, 'hall-charges.json')

export class HallSettingsValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HallSettingsValidationError'
  }
}

export class HallFloorNotFoundError extends Error {
  constructor() {
    super('Floor not found.')
    this.name = 'HallFloorNotFoundError'
  }
}

export class HallNotFoundError extends Error {
  constructor() {
    super('Hall not found.')
    this.name = 'HallNotFoundError'
  }
}

export class HallChargeNotFoundError extends Error {
  constructor() {
    super('Hall charge not found.')
    this.name = 'HallChargeNotFoundError'
  }
}

export class HallSettingsDuplicateError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HallSettingsDuplicateError'
  }
}

export class HallSettingsInUseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HallSettingsInUseError'
  }
}

async function readJson<T>(path: string, isValid: (value: unknown) => value is T[]): Promise<T[]> {
  let contents: string
  try {
    contents = await readFile(path, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }
  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed) || !isValid(parsed)) {
    throw new Error(`The hall settings data file ${path} has an invalid format.`)
  }
  return parsed
}

async function writeJson<T>(path: string, records: T[]): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const temporaryPath = `${path}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(records, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  })
  await rename(temporaryPath, path)
}

function isFloor(value: unknown): value is HallFloor {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return typeof record.id === 'string' &&
    typeof record.name === 'string' &&
    typeof record.createdAt === 'string' &&
    typeof record.updatedAt === 'string'
}

function isHall(value: unknown): value is Hall {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return typeof record.id === 'string' &&
    typeof record.name === 'string' &&
    typeof record.floorId === 'string' &&
    typeof record.floorName === 'string' &&
    typeof record.createdAt === 'string' &&
    typeof record.updatedAt === 'string'
}

function isCharge(value: unknown): value is HallCharge {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return typeof record.id === 'string' &&
    typeof record.hallId === 'string' &&
    typeof record.hallName === 'string' &&
    typeof record.chargeName === 'string' &&
    typeof record.amountRupees === 'number' &&
    (record.cgstPercent === undefined ||
      (typeof record.cgstPercent === 'number' && Number.isFinite(record.cgstPercent))) &&
    (record.sgstPercent === undefined ||
      (typeof record.sgstPercent === 'number' && Number.isFinite(record.sgstPercent))) &&
    typeof record.createdAt === 'string' &&
    typeof record.updatedAt === 'string'
}

function nameKey(name: string): string {
  return name.normalize('NFC').trim().toLocaleLowerCase('en-US')
}

function normalizedName(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new HallSettingsValidationError(`${label} is required.`)
  const name = value.trim().normalize('NFC')
  if (!name || name.length > 120) {
    throw new HallSettingsValidationError(`${label} must contain 1 to 120 characters.`)
  }
  return name
}

export async function listHallFloors(): Promise<HallFloor[]> {
  const records = await readJson(floorsPath, (value): value is HallFloor[] =>
    Array.isArray(value) && value.every(isFloor))
  return records.sort((left, right) => left.name.localeCompare(right.name))
}

export async function createHallFloor(input: NewHallFloor): Promise<HallFloor> {
  return serializeMasterWrite(async () => {
    const name = normalizedName(input.name, 'Floor name')
    const records = await listHallFloors()
    if (records.some((record) => nameKey(record.name) === nameKey(name))) {
      throw new HallSettingsDuplicateError('A floor with this name already exists.')
    }
    const now = new Date().toISOString()
    const record: HallFloor = { id: randomUUID(), name, createdAt: now, updatedAt: now }
    await writeJson(floorsPath, [...records, record])
    return record
  })
}

export async function updateHallFloor(id: string, input: NewHallFloor): Promise<HallFloor> {
  return serializeMasterWrite(async () => {
    const name = normalizedName(input.name, 'Floor name')
    const records = await listHallFloors()
    const index = records.findIndex((record) => record.id === id)
    if (index === -1) throw new HallFloorNotFoundError()
    if (records.some((record) => record.id !== id && nameKey(record.name) === nameKey(name))) {
      throw new HallSettingsDuplicateError('A floor with this name already exists.')
    }
    const updated: HallFloor = { ...records[index], name, updatedAt: new Date().toISOString() }
    records[index] = updated
    await writeJson(floorsPath, records)

    const halls = await listHalls()
    await writeJson(hallsPath, halls.map((hall) =>
      hall.floorId === id ? { ...hall, floorName: name, updatedAt: updated.updatedAt } : hall,
    ))
    return updated
  })
}

export async function deleteHallFloor(id: string): Promise<void> {
  return serializeMasterWrite(async () => {
    const halls = await listHalls()
    if (halls.some((hall) => hall.floorId === id)) {
      throw new HallSettingsInUseError('This floor cannot be deleted because halls are assigned to it.')
    }
    const records = await listHallFloors()
    if (!records.some((record) => record.id === id)) throw new HallFloorNotFoundError()
    await writeJson(floorsPath, records.filter((record) => record.id !== id))
  })
}

export async function listHalls(): Promise<Hall[]> {
  const records = await readJson(hallsPath, (value): value is Hall[] =>
    Array.isArray(value) && value.every(isHall))
  return records.sort((left, right) => left.name.localeCompare(right.name))
}

export async function createHall(input: NewHall): Promise<Hall> {
  return serializeMasterWrite(async () => {
    const name = normalizedName(input.name, 'Hall name')
    if (typeof input.floorId !== 'string' || !input.floorId) {
      throw new HallSettingsValidationError('Select a floor.')
    }
    const floors = await listHallFloors()
    const floor = floors.find((record) => record.id === input.floorId)
    if (!floor) throw new HallFloorNotFoundError()
    const records = await listHalls()
    if (records.some((record) => nameKey(record.name) === nameKey(name))) {
      throw new HallSettingsDuplicateError('A hall with this name already exists.')
    }
    const now = new Date().toISOString()
    const record: Hall = {
      id: randomUUID(),
      name,
      floorId: floor.id,
      floorName: floor.name,
      createdAt: now,
      updatedAt: now,
    }
    await writeJson(hallsPath, [...records, record])
    return record
  })
}

export async function updateHall(id: string, input: NewHall): Promise<Hall> {
  return serializeMasterWrite(async () => {
    const name = normalizedName(input.name, 'Hall name')
    const floors = await listHallFloors()
    const floor = floors.find((record) => record.id === input.floorId)
    if (!floor) throw new HallFloorNotFoundError()
    const records = await listHalls()
    const index = records.findIndex((record) => record.id === id)
    if (index === -1) throw new HallNotFoundError()
    if (records.some((record) => record.id !== id && nameKey(record.name) === nameKey(name))) {
      throw new HallSettingsDuplicateError('A hall with this name already exists.')
    }
    const updated: Hall = {
      ...records[index],
      name,
      floorId: floor.id,
      floorName: floor.name,
      updatedAt: new Date().toISOString(),
    }
    records[index] = updated
    await writeJson(hallsPath, records)
    const charges = await listHallCharges()
    await writeJson(chargesPath, charges.map((charge) =>
      charge.hallId === id
        ? { ...charge, hallName: name, updatedAt: updated.updatedAt }
        : charge,
    ))
    return updated
  })
}

export async function deleteHall(id: string): Promise<void> {
  return serializeMasterWrite(async () => {
    const charges = await listHallCharges()
    if (charges.some((charge) => charge.hallId === id)) {
      throw new HallSettingsInUseError('This hall cannot be deleted because charges are configured for it.')
    }
    const records = await listHalls()
    if (!records.some((record) => record.id === id)) throw new HallNotFoundError()
    await writeJson(hallsPath, records.filter((record) => record.id !== id))
  })
}

export async function listHallCharges(): Promise<HallCharge[]> {
  const records = await readJson(chargesPath, (value): value is HallCharge[] =>
    Array.isArray(value) && value.every(isCharge))
  const normalized = records.map((record) => ({
    ...record,
    cgstPercent: record.cgstPercent ?? 0,
    sgstPercent: record.sgstPercent ?? 0,
  }))
  return normalized.sort((left, right) =>
    `${left.hallName}-${left.chargeName}`.localeCompare(`${right.hallName}-${right.chargeName}`),
  )
}

export async function createHallCharge(input: NewHallCharge): Promise<HallCharge> {
  return serializeMasterWrite(async () => {
    const chargeName = normalizedName(input.chargeName, 'Charge name')
    const amount = Number(input.amountRupees)
    if (!Number.isFinite(amount) || amount < 0) {
      throw new HallSettingsValidationError('Charge amount must be a non-negative number.')
    }
    const cgstPercent = Number(input.cgstPercent)
    const sgstPercent = Number(input.sgstPercent)
    if (
      !Number.isFinite(cgstPercent) ||
      cgstPercent < 0 ||
      cgstPercent > 100 ||
      !Number.isFinite(sgstPercent) ||
      sgstPercent < 0 ||
      sgstPercent > 100
    ) {
      throw new HallSettingsValidationError('CGST and SGST must be percentages from 0 to 100.')
    }
    const halls = await listHalls()
    const hall = halls.find((record) => record.id === input.hallId)
    if (!hall) throw new HallNotFoundError()
    const records = await listHallCharges()
    if (records.some((record) =>
      record.hallId === hall.id && nameKey(record.chargeName) === nameKey(chargeName),
    )) {
      throw new HallSettingsDuplicateError('This charge is already configured for the hall.')
    }
    const now = new Date().toISOString()
    const record: HallCharge = {
      id: randomUUID(),
      hallId: hall.id,
      hallName: hall.name,
      chargeName,
      amountRupees: Math.round(amount * 100) / 100,
      cgstPercent: Math.round(cgstPercent * 100) / 100,
      sgstPercent: Math.round(sgstPercent * 100) / 100,
      createdAt: now,
      updatedAt: now,
    }
    await writeJson(chargesPath, [...records, record])
    return record
  })
}

export async function updateHallCharge(id: string, input: NewHallCharge): Promise<HallCharge> {
  return serializeMasterWrite(async () => {
    const chargeName = normalizedName(input.chargeName, 'Charge name')
    const amount = Number(input.amountRupees)
    if (!Number.isFinite(amount) || amount < 0) {
      throw new HallSettingsValidationError('Charge amount must be a non-negative number.')
    }
    const cgstPercent = Number(input.cgstPercent)
    const sgstPercent = Number(input.sgstPercent)
    if (
      !Number.isFinite(cgstPercent) ||
      cgstPercent < 0 ||
      cgstPercent > 100 ||
      !Number.isFinite(sgstPercent) ||
      sgstPercent < 0 ||
      sgstPercent > 100
    ) {
      throw new HallSettingsValidationError('CGST and SGST must be percentages from 0 to 100.')
    }
    const halls = await listHalls()
    const hall = halls.find((record) => record.id === input.hallId)
    if (!hall) throw new HallNotFoundError()
    const records = await listHallCharges()
    const index = records.findIndex((record) => record.id === id)
    if (index === -1) throw new HallChargeNotFoundError()
    if (records.some((record) =>
      record.id !== id &&
      record.hallId === hall.id &&
      nameKey(record.chargeName) === nameKey(chargeName),
    )) {
      throw new HallSettingsDuplicateError('This charge is already configured for the hall.')
    }
    const updated: HallCharge = {
      ...records[index],
      hallId: hall.id,
      hallName: hall.name,
      chargeName,
      amountRupees: Math.round(amount * 100) / 100,
      cgstPercent: Math.round(cgstPercent * 100) / 100,
      sgstPercent: Math.round(sgstPercent * 100) / 100,
      updatedAt: new Date().toISOString(),
    }
    records[index] = updated
    await writeJson(chargesPath, records)
    return updated
  })
}

export async function deleteHallCharge(id: string): Promise<void> {
  return serializeMasterWrite(async () => {
    const records = await listHallCharges()
    if (!records.some((record) => record.id === id)) throw new HallChargeNotFoundError()
    await writeJson(chargesPath, records.filter((record) => record.id !== id))
  })
}
