import { randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { PoolConnection } from 'mysql2/promise'
import type { Deity, DeityUpdate, NewDeity } from '../models/deity.js'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'

type DeityRow = RowDataPacket & {
  id: string
  name: string
  created_at: Date | string
  updated_at: Date | string
}

export class DeityNotFoundError extends Error {
  constructor() {
    super('Deity not found.')
    this.name = 'DeityNotFoundError'
  }
}

export class DeityInUseError extends Error {
  constructor() {
    super('This deity cannot be deleted because seva master or booking records are linked to it.')
    this.name = 'DeityInUseError'
  }
}

export class DeityDuplicateNameError extends Error {
  constructor() {
    super('A deity with this name already exists.')
    this.name = 'DeityDuplicateNameError'
  }
}

function toIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid deity date.')
  return date.toISOString()
}

function toDeity(row: DeityRow): Deity {
  return {
    id: row.id,
    name: row.name,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

function nameKey(name: string): string {
  return name.normalize('NFC').trim().toLocaleLowerCase('en-US')
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

async function readDeities(connection?: PoolConnection): Promise<Deity[]> {
  const executor = connection ?? getMysqlPool()
  const [rows] = await executor.execute<DeityRow[]>(
    'SELECT id, name, created_at, updated_at FROM deities',
  )
  return rows.map(toDeity)
}

export async function listDeities(): Promise<Deity[]> {
  return (await readDeities()).sort((left, right) => left.name.localeCompare(right.name))
}

export async function getDeityById(id: string): Promise<Deity | undefined> {
  return (await readDeities()).find((deity) => deity.id === id)
}

export function addDeity(input: NewDeity): Promise<Deity> {
  return withMysqlTransaction(async (connection) => {
    const deities = await readDeities(connection)
    if (deities.some((deity) => nameKey(deity.name) === nameKey(input.name))) {
      throw new DeityDuplicateNameError()
    }
    const now = new Date()
    const deity: Deity = {
      id: randomUUID(),
      ...input,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }
    try {
      await connection.execute(
        'INSERT INTO deities (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
        [deity.id, deity.name, now, now],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') throw new DeityDuplicateNameError()
      throw error
    }
    return deity
  })
}

export function editDeity(id: string, update: DeityUpdate): Promise<Deity> {
  return withMysqlTransaction(async (connection) => {
    const deities = await readDeities(connection)
    const existing = deities.find((deity) => deity.id === id)
    if (!existing) throw new DeityNotFoundError()
    if (
      deities.some(
        (deity) => deity.id !== id && nameKey(deity.name) === nameKey(update.name),
      )
    ) {
      throw new DeityDuplicateNameError()
    }
    const updatedAt = new Date()
    try {
      await connection.execute(
        'UPDATE deities SET name = ?, updated_at = ? WHERE id = ?',
        [update.name, updatedAt, id],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') throw new DeityDuplicateNameError()
      throw error
    }
    return { ...existing, name: update.name, updatedAt: updatedAt.toISOString() }
  })
}

export function removeDeity(id: string): Promise<void> {
  return withMysqlTransaction(async (connection) => {
    const [result] = await connection.execute('DELETE FROM deities WHERE id = ?', [id])
    if (!('affectedRows' in result) || result.affectedRows !== 1) {
      throw new DeityNotFoundError()
    }
  }).catch((error: unknown) => {
    if (errorCode(error) === 'ER_ROW_IS_REFERENCED_2') throw new DeityInUseError()
    throw error
  })
}
