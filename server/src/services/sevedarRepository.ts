import { randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { PoolConnection } from 'mysql2/promise'
import type { NewSevedar, Sevedar } from '../models/sevedar.js'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'
import { decryptSensitiveField, encryptSensitiveField } from '../utils/sensitiveData.js'

type SevedarRow = RowDataPacket & {
  id: string
  first_name: string
  last_name: string
  primary_mobile: string
  address: string
  pan_ciphertext: Buffer
  pan_nonce: Buffer
  pan_auth_tag: Buffer
  pan_key_version: string
  family_code: string
  created_at: Date | string
  updated_at: Date | string
}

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

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

function toIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid Sevedar date.')
  return date.toISOString()
}

function toSevedar(row: SevedarRow): Sevedar {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    primaryMobile: row.primary_mobile,
    address: row.address,
    panCardNumber: decryptSensitiveField({
      ciphertext: row.pan_ciphertext,
      nonce: row.pan_nonce,
      authTag: row.pan_auth_tag,
      keyVersion: row.pan_key_version,
    }),
    familyCode: row.family_code,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

async function readSevedars(connection?: PoolConnection): Promise<Sevedar[]> {
  const executor = connection ?? getMysqlPool()
  const [rows] = await executor.execute<SevedarRow[]>(
    `SELECT id, first_name, last_name, primary_mobile, address, pan_ciphertext,
       pan_nonce, pan_auth_tag, pan_key_version, family_code, created_at, updated_at
     FROM sevedars`,
  )
  return rows.map(toSevedar)
}

function normalizeSearch(value: string): string {
  return value.trim().normalize('NFC').toLocaleLowerCase('en-US')
}

function filterSevedars(sevedars: Sevedar[], search: string): Sevedar[] {
  return sevedars
    .filter((sevedar) =>
      !search || [
        sevedar.firstName,
        sevedar.lastName,
        `${sevedar.firstName} ${sevedar.lastName}`,
        sevedar.primaryMobile,
        sevedar.address,
      ].some((value) => normalizeSearch(value).includes(search)),
    )
    .sort((left, right) =>
      `${left.firstName} ${left.lastName}`.localeCompare(`${right.firstName} ${right.lastName}`),
    )
}

export function listSevedars(searchText = ''): Promise<Sevedar[]> {
  return readSevedars().then((sevedars) => filterSevedars(sevedars, normalizeSearch(searchText)))
}

export async function getSevedarById(id: string): Promise<Sevedar | undefined> {
  return (await readSevedars()).find((sevedar) => sevedar.id === id)
}

export function addSevedar(input: NewSevedar): Promise<Sevedar> {
  return withMysqlTransaction(async (connection) => {
    const now = new Date()
    const encryptedPan = encryptSensitiveField('')
    const sevedar: Sevedar = {
      id: randomUUID(),
      ...input,
      panCardNumber: '',
      familyCode: '',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }
    await connection.execute(
      `INSERT INTO sevedars
       (id, first_name, last_name, primary_mobile, address, pan_ciphertext, pan_nonce,
        pan_auth_tag, pan_key_version, family_code, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        sevedar.id,
        sevedar.firstName,
        sevedar.lastName,
        sevedar.primaryMobile,
        sevedar.address,
        encryptedPan.ciphertext,
        encryptedPan.nonce,
        encryptedPan.authTag,
        encryptedPan.keyVersion,
        sevedar.familyCode,
        now,
        now,
      ],
    )
    return sevedar
  })
}

export function updateSevedar(id: string, input: NewSevedar): Promise<Sevedar> {
  return withMysqlTransaction(async (connection) => {
    const existing = (await readSevedars(connection)).find((sevedar) => sevedar.id === id)
    if (!existing) throw new SevedarNotFoundError()
    const updatedAt = new Date()
    await connection.execute(
      `UPDATE sevedars SET first_name = ?, last_name = ?, primary_mobile = ?, address = ?,
       updated_at = ? WHERE id = ?`,
      [input.firstName, input.lastName, input.primaryMobile, input.address, updatedAt, id],
    )
    return { ...existing, ...input, updatedAt: updatedAt.toISOString() }
  })
}

export function deleteSevedar(id: string): Promise<void> {
  return withMysqlTransaction(async (connection) => {
    const [result] = await connection.execute('DELETE FROM sevedars WHERE id = ?', [id])
    if (!('affectedRows' in result) || result.affectedRows !== 1) throw new SevedarNotFoundError()
  }).catch((error: unknown) => {
    if (errorCode(error) === 'ER_ROW_IS_REFERENCED_2') throw new SevedarInUseError()
    throw error
  })
}
