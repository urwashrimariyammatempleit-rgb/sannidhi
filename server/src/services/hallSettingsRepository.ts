import { randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { PoolConnection } from 'mysql2/promise'
import type {
  Hall,
  HallCharge,
  HallFloor,
  NewHall,
  NewHallCharge,
  NewHallFloor,
} from '../models/hallSettings.js'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'

type HallFloorRow = RowDataPacket & {
  id: string
  name: string
  created_at: Date | string
  updated_at: Date | string
}
type HallRow = RowDataPacket & {
  id: string
  name: string
  floor_id: string
  floor_name_snapshot: string
  created_at: Date | string
  updated_at: Date | string
}
type HallChargeRow = RowDataPacket & {
  id: string
  hall_id: string
  hall_name_snapshot: string
  charge_name: string
  amount: string | number
  cgst_percent: string | number
  sgst_percent: string | number
  created_at: Date | string
  updated_at: Date | string
}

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

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

function toIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid hall settings date.')
  return date.toISOString()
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

function normalizedAmount(value: unknown): number {
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount < 0) {
    throw new HallSettingsValidationError('Charge amount must be a non-negative number.')
  }
  return Math.round(amount * 100) / 100
}

function normalizedPercent(value: unknown): number {
  const percent = Number(value)
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
    throw new HallSettingsValidationError('CGST and SGST must be percentages from 0 to 100.')
  }
  return Math.round(percent * 100) / 100
}

async function readFloors(connection?: PoolConnection): Promise<HallFloor[]> {
  const executor = connection ?? getMysqlPool()
  const [rows] = await executor.execute<HallFloorRow[]>(
    'SELECT id, name, created_at, updated_at FROM hall_floors',
  )
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }))
}

async function readHalls(connection?: PoolConnection): Promise<Hall[]> {
  const executor = connection ?? getMysqlPool()
  const [rows] = await executor.execute<HallRow[]>(
    'SELECT id, name, floor_id, floor_name_snapshot, created_at, updated_at FROM halls',
  )
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    floorId: row.floor_id,
    floorName: row.floor_name_snapshot,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }))
}

async function readCharges(connection?: PoolConnection): Promise<HallCharge[]> {
  const executor = connection ?? getMysqlPool()
  const [rows] = await executor.execute<HallChargeRow[]>(
    `SELECT id, hall_id, hall_name_snapshot, charge_name, amount, cgst_percent, sgst_percent,
       created_at, updated_at FROM hall_charges`,
  )
  return rows.map((row) => ({
    id: row.id,
    hallId: row.hall_id,
    hallName: row.hall_name_snapshot,
    chargeName: row.charge_name,
    amountRupees: Number(row.amount),
    cgstPercent: Number(row.cgst_percent),
    sgstPercent: Number(row.sgst_percent),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }))
}

export async function listHallFloors(): Promise<HallFloor[]> {
  return (await readFloors()).sort((left, right) => left.name.localeCompare(right.name))
}

export async function createHallFloor(input: NewHallFloor): Promise<HallFloor> {
  return withMysqlTransaction(async (connection) => {
    const name = normalizedName(input.name, 'Floor name')
    const floors = await readFloors(connection)
    if (floors.some((floor) => nameKey(floor.name) === nameKey(name))) {
      throw new HallSettingsDuplicateError('A floor with this name already exists.')
    }
    const now = new Date()
    const floor: HallFloor = { id: randomUUID(), name, createdAt: now.toISOString(), updatedAt: now.toISOString() }
    try {
      await connection.execute(
        'INSERT INTO hall_floors (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
        [floor.id, floor.name, now, now],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') throw new HallSettingsDuplicateError('A floor with this name already exists.')
      throw error
    }
    return floor
  })
}

export async function updateHallFloor(id: string, input: NewHallFloor): Promise<HallFloor> {
  return withMysqlTransaction(async (connection) => {
    const name = normalizedName(input.name, 'Floor name')
    const floors = await readFloors(connection)
    const existing = floors.find((floor) => floor.id === id)
    if (!existing) throw new HallFloorNotFoundError()
    if (floors.some((floor) => floor.id !== id && nameKey(floor.name) === nameKey(name))) {
      throw new HallSettingsDuplicateError('A floor with this name already exists.')
    }
    const updatedAt = new Date()
    try {
      await connection.execute('UPDATE hall_floors SET name = ?, updated_at = ? WHERE id = ?', [name, updatedAt, id])
      await connection.execute(
        'UPDATE halls SET floor_name_snapshot = ?, updated_at = ? WHERE floor_id = ?',
        [name, updatedAt, id],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') throw new HallSettingsDuplicateError('A floor with this name already exists.')
      throw error
    }
    return { ...existing, name, updatedAt: updatedAt.toISOString() }
  })
}

export async function deleteHallFloor(id: string): Promise<void> {
  return withMysqlTransaction(async (connection) => {
    const floors = await readFloors(connection)
    if (!floors.some((floor) => floor.id === id)) throw new HallFloorNotFoundError()
    const halls = await readHalls(connection)
    if (halls.some((hall) => hall.floorId === id)) {
      throw new HallSettingsInUseError('This floor cannot be deleted because halls are assigned to it.')
    }
    try {
      await connection.execute('DELETE FROM hall_floors WHERE id = ?', [id])
    } catch (error) {
      if (errorCode(error) === 'ER_ROW_IS_REFERENCED_2') {
        throw new HallSettingsInUseError('This floor cannot be deleted because halls are assigned to it.')
      }
      throw error
    }
  })
}

export async function listHalls(): Promise<Hall[]> {
  return (await readHalls()).sort((left, right) => left.name.localeCompare(right.name))
}

export async function createHall(input: NewHall): Promise<Hall> {
  return withMysqlTransaction(async (connection) => {
    const name = normalizedName(input.name, 'Hall name')
    if (typeof input.floorId !== 'string' || !input.floorId) {
      throw new HallSettingsValidationError('Select a floor.')
    }
    const floor = (await readFloors(connection)).find((record) => record.id === input.floorId)
    if (!floor) throw new HallFloorNotFoundError()
    const halls = await readHalls(connection)
    if (halls.some((hall) => nameKey(hall.name) === nameKey(name))) {
      throw new HallSettingsDuplicateError('A hall with this name already exists.')
    }
    const now = new Date()
    const hall: Hall = {
      id: randomUUID(),
      name,
      floorId: floor.id,
      floorName: floor.name,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }
    try {
      await connection.execute(
        'INSERT INTO halls (id, name, floor_id, floor_name_snapshot, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [hall.id, hall.name, hall.floorId, hall.floorName, now, now],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') throw new HallSettingsDuplicateError('A hall with this name already exists.')
      if (errorCode(error) === 'ER_NO_REFERENCED_ROW_2') throw new HallFloorNotFoundError()
      throw error
    }
    return hall
  })
}

export async function updateHall(id: string, input: NewHall): Promise<Hall> {
  return withMysqlTransaction(async (connection) => {
    const name = normalizedName(input.name, 'Hall name')
    const floors = await readFloors(connection)
    const floor = floors.find((record) => record.id === input.floorId)
    if (!floor) throw new HallFloorNotFoundError()
    const halls = await readHalls(connection)
    const existing = halls.find((hall) => hall.id === id)
    if (!existing) throw new HallNotFoundError()
    if (halls.some((hall) => hall.id !== id && nameKey(hall.name) === nameKey(name))) {
      throw new HallSettingsDuplicateError('A hall with this name already exists.')
    }
    const updatedAt = new Date()
    try {
      await connection.execute(
        'UPDATE halls SET name = ?, floor_id = ?, floor_name_snapshot = ?, updated_at = ? WHERE id = ?',
        [name, floor.id, floor.name, updatedAt, id],
      )
      await connection.execute(
        'UPDATE hall_charges SET hall_name_snapshot = ?, updated_at = ? WHERE hall_id = ?',
        [name, updatedAt, id],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') throw new HallSettingsDuplicateError('A hall with this name already exists.')
      throw error
    }
    return { ...existing, name, floorId: floor.id, floorName: floor.name, updatedAt: updatedAt.toISOString() }
  })
}

export async function deleteHall(id: string): Promise<void> {
  return withMysqlTransaction(async (connection) => {
    const halls = await readHalls(connection)
    if (!halls.some((hall) => hall.id === id)) throw new HallNotFoundError()
    if ((await readCharges(connection)).some((charge) => charge.hallId === id)) {
      throw new HallSettingsInUseError('This hall cannot be deleted because charges are configured for it.')
    }
    try {
      await connection.execute('DELETE FROM halls WHERE id = ?', [id])
    } catch (error) {
      if (errorCode(error) === 'ER_ROW_IS_REFERENCED_2') {
        throw new HallSettingsInUseError('This hall has booking history and cannot be deleted.')
      }
      throw error
    }
  })
}

export async function listHallCharges(): Promise<HallCharge[]> {
  return (await readCharges()).sort((left, right) =>
    `${left.hallName}-${left.chargeName}`.localeCompare(`${right.hallName}-${right.chargeName}`),
  )
}

export async function createHallCharge(input: NewHallCharge): Promise<HallCharge> {
  return withMysqlTransaction(async (connection) => {
    const chargeName = normalizedName(input.chargeName, 'Charge name')
    const amount = normalizedAmount(input.amountRupees)
    const cgstPercent = normalizedPercent(input.cgstPercent)
    const sgstPercent = normalizedPercent(input.sgstPercent)
    const hall = (await readHalls(connection)).find((record) => record.id === input.hallId)
    if (!hall) throw new HallNotFoundError()
    const charges = await readCharges(connection)
    if (charges.some((charge) =>
      charge.hallId === hall.id && nameKey(charge.chargeName) === nameKey(chargeName),
    )) {
      throw new HallSettingsDuplicateError('This charge is already configured for the hall.')
    }
    const now = new Date()
    const charge: HallCharge = {
      id: randomUUID(),
      hallId: hall.id,
      hallName: hall.name,
      chargeName,
      amountRupees: amount,
      cgstPercent,
      sgstPercent,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }
    try {
      await connection.execute(
        `INSERT INTO hall_charges
         (id, hall_id, hall_name_snapshot, charge_name, amount, cgst_percent, sgst_percent, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [charge.id, hall.id, hall.name, chargeName, amount.toFixed(2), cgstPercent.toFixed(2), sgstPercent.toFixed(2), now, now],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') {
        throw new HallSettingsDuplicateError('This charge is already configured for the hall.')
      }
      throw error
    }
    return charge
  })
}

export async function updateHallCharge(id: string, input: NewHallCharge): Promise<HallCharge> {
  return withMysqlTransaction(async (connection) => {
    const chargeName = normalizedName(input.chargeName, 'Charge name')
    const amount = normalizedAmount(input.amountRupees)
    const cgstPercent = normalizedPercent(input.cgstPercent)
    const sgstPercent = normalizedPercent(input.sgstPercent)
    const hall = (await readHalls(connection)).find((record) => record.id === input.hallId)
    if (!hall) throw new HallNotFoundError()
    const charges = await readCharges(connection)
    const existing = charges.find((charge) => charge.id === id)
    if (!existing) throw new HallChargeNotFoundError()
    if (charges.some((charge) =>
      charge.id !== id &&
      charge.hallId === hall.id &&
      nameKey(charge.chargeName) === nameKey(chargeName),
    )) {
      throw new HallSettingsDuplicateError('This charge is already configured for the hall.')
    }
    const updatedAt = new Date()
    try {
      await connection.execute(
        `UPDATE hall_charges SET hall_id = ?, hall_name_snapshot = ?, charge_name = ?,
         amount = ?, cgst_percent = ?, sgst_percent = ?, updated_at = ? WHERE id = ?`,
        [hall.id, hall.name, chargeName, amount.toFixed(2), cgstPercent.toFixed(2), sgstPercent.toFixed(2), updatedAt, id],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') {
        throw new HallSettingsDuplicateError('This charge is already configured for the hall.')
      }
      if (errorCode(error) === 'ER_NO_REFERENCED_ROW_2') throw new HallNotFoundError()
      throw error
    }
    return {
      ...existing,
      hallId: hall.id,
      hallName: hall.name,
      chargeName,
      amountRupees: amount,
      cgstPercent,
      sgstPercent,
      updatedAt: updatedAt.toISOString(),
    }
  })
}

export async function deleteHallCharge(id: string): Promise<void> {
  return withMysqlTransaction(async (connection) => {
    const charges = await readCharges(connection)
    if (!charges.some((charge) => charge.id === id)) throw new HallChargeNotFoundError()
    try {
      await connection.execute('DELETE FROM hall_charges WHERE id = ?', [id])
    } catch (error) {
      if (errorCode(error) === 'ER_ROW_IS_REFERENCED_2') {
        throw new HallSettingsInUseError('This hall charge has booking history and cannot be deleted.')
      }
      throw error
    }
  })
}
