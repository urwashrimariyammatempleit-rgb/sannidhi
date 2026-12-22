import { randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { PoolConnection } from 'mysql2/promise'
import type { DonationType, DonationTypeDetails } from '../models/donationType.js'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'

type DonationTypeRow = RowDataPacket & {
  id: string
  donation_type: string
  amount: string | number
  is_corpus_fund: number | boolean
  ledger_name: string
  link_with_inventory: number | boolean
  token_prefix: string | null
  token_prefix_history: string | unknown[] | null
  created_at: Date | string
  updated_at: Date | string
}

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

function toIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid Donation Type date.')
  return date.toISOString()
}

function toStoredDonationType(row: DonationTypeRow): StoredDonationType {
  let history: string[] | undefined
  if (Array.isArray(row.token_prefix_history)) {
    history = row.token_prefix_history.filter((item): item is string => typeof item === 'string')
  } else if (typeof row.token_prefix_history === 'string') {
    const parsed: unknown = JSON.parse(row.token_prefix_history)
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) history = parsed
  }
  return {
    id: row.id,
    donationType: row.donation_type,
    amount: Number(row.amount),
    isCorpusFund: Boolean(row.is_corpus_fund),
    ledgerName: row.ledger_name,
    linkWithInventory: Boolean(row.link_with_inventory),
    ...(row.token_prefix ? { tokenPrefix: row.token_prefix } : {}),
    ...(history ? { tokenPrefixHistory: history } : {}),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

function toPublicDonationType(record: StoredDonationType): DonationType {
  const { tokenPrefix: _tokenPrefix, tokenPrefixHistory: _tokenPrefixHistory, ...publicRecord } = record
  return publicRecord
}

function nameKey(name: string): string {
  return name.normalize('NFC').trim().toLocaleLowerCase('en-US')
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

async function readDonationTypes(connection?: PoolConnection): Promise<StoredDonationType[]> {
  const executor = connection ?? getMysqlPool()
  const [rows] = await executor.execute<DonationTypeRow[]>(
    `SELECT id, donation_type, amount, is_corpus_fund, ledger_name, link_with_inventory,
       token_prefix, token_prefix_history, created_at, updated_at
     FROM donation_types`,
  )
  return rows.map(toStoredDonationType)
}

export async function listDonationTypes(): Promise<DonationType[]> {
  return (await readDonationTypes())
    .sort((left, right) => left.donationType.localeCompare(right.donationType))
    .map(toPublicDonationType)
}

export function addDonationType(input: DonationTypeDetails): Promise<DonationType> {
  return withMysqlTransaction(async (connection) => {
    const records = await readDonationTypes(connection)
    if (records.some((record) => nameKey(record.donationType) === nameKey(input.donationType))) {
      throw new DonationTypeDuplicateNameError()
    }
    const now = new Date()
    const record: StoredDonationType = {
      id: randomUUID(),
      ...input,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }
    try {
      await connection.execute(
        `INSERT INTO donation_types
         (id, donation_type, amount, is_corpus_fund, ledger_name, link_with_inventory,
          token_prefix, token_prefix_history, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
        [
          record.id,
          record.donationType,
          record.amount.toFixed(2),
          record.isCorpusFund,
          record.ledgerName,
          record.linkWithInventory,
          now,
          now,
        ],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') throw new DonationTypeDuplicateNameError()
      throw error
    }
    return toPublicDonationType(record)
  })
}

export function editDonationType(
  id: string,
  update: DonationTypeDetails,
): Promise<DonationType> {
  return withMysqlTransaction(async (connection) => {
    const records = await readDonationTypes(connection)
    const existing = records.find((record) => record.id === id)
    if (!existing) throw new DonationTypeNotFoundError()
    if (
      records.some(
        (record) => record.id !== id && nameKey(record.donationType) === nameKey(update.donationType),
      )
    ) {
      throw new DonationTypeDuplicateNameError()
    }
    const updatedAt = new Date()
    try {
      await connection.execute(
        `UPDATE donation_types SET donation_type = ?, amount = ?, is_corpus_fund = ?,
         ledger_name = ?, link_with_inventory = ?, token_prefix = NULL,
         token_prefix_history = NULL, updated_at = ? WHERE id = ?`,
        [
          update.donationType,
          update.amount.toFixed(2),
          update.isCorpusFund,
          update.ledgerName,
          update.linkWithInventory,
          updatedAt,
          id,
        ],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') throw new DonationTypeDuplicateNameError()
      throw error
    }
    return toPublicDonationType({ ...existing, ...update, updatedAt: updatedAt.toISOString() })
  })
}

export function removeDonationType(id: string): Promise<void> {
  return withMysqlTransaction(async (connection) => {
    const [result] = await connection.execute('DELETE FROM donation_types WHERE id = ?', [id])
    if (!('affectedRows' in result) || result.affectedRows !== 1) {
      throw new DonationTypeNotFoundError()
    }
  }).catch((error: unknown) => {
    if (errorCode(error) === 'ER_ROW_IS_REFERENCED_2') throw new DonationTypeInUseError()
    throw error
  })
}
