import { randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { PoolConnection } from 'mysql2/promise'
import type { NamedMasterEntry, NamedMasterInput } from '../models/namedMaster.js'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'

type NamedMasterRow = RowDataPacket & {
  id: string
  name: string
  created_at: Date | string
  updated_at: Date | string
}

export class NamedMasterNotFoundError extends Error {
  constructor(masterLabel: string) {
    super(`${masterLabel} entry not found.`)
    this.name = 'NamedMasterNotFoundError'
  }
}

export class NamedMasterDuplicateNameError extends Error {
  constructor(masterLabel: string) {
    super(`A ${masterLabel} entry with this name already exists.`)
    this.name = 'NamedMasterDuplicateNameError'
  }
}

export class NamedMasterInUseError extends Error {
  constructor(masterLabel: string) {
    super(`This ${masterLabel} is referenced by financial history and cannot be deleted.`)
    this.name = 'NamedMasterInUseError'
  }
}

export type NamedMasterRepository = {
  list(): Promise<NamedMasterEntry[]>
  create(input: NamedMasterInput): Promise<NamedMasterEntry>
  update(id: string, input: NamedMasterInput): Promise<NamedMasterEntry>
  remove(id: string): Promise<void>
}

function toIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid named master date.')
  return date.toISOString()
}

function toEntry(row: NamedMasterRow): NamedMasterEntry {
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

export function createNamedMasterRepository(
  masterLabel: string,
  dataFileName: string,
): NamedMasterRepository {
  if (dataFileName !== 'miscellaneous-receipt-items.json') {
    throw new Error('Unsupported named master repository.')
  }

  async function readEntries(connection?: PoolConnection): Promise<NamedMasterEntry[]> {
    const executor = connection ?? getMysqlPool()
    const [rows] = await executor.execute<NamedMasterRow[]>(
      'SELECT id, name, created_at, updated_at FROM miscellaneous_receipt_item_master',
    )
    return rows.map(toEntry)
  }

  return {
    list: () =>
      readEntries().then((entries) => entries.sort((left, right) => left.name.localeCompare(right.name))),
    create: (input) =>
      withMysqlTransaction(async (connection) => {
        const entries = await readEntries(connection)
        if (entries.some((entry) => nameKey(entry.name) === nameKey(input.name))) {
          throw new NamedMasterDuplicateNameError(masterLabel)
        }
        const now = new Date()
        const entry: NamedMasterEntry = {
          id: randomUUID(),
          ...input,
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        }
        try {
          await connection.execute(
            'INSERT INTO miscellaneous_receipt_item_master (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
            [entry.id, entry.name, now, now],
          )
        } catch (error) {
          if (errorCode(error) === 'ER_DUP_ENTRY') throw new NamedMasterDuplicateNameError(masterLabel)
          throw error
        }
        return entry
      }),
    update: (id, input) =>
      withMysqlTransaction(async (connection) => {
        const entries = await readEntries(connection)
        const existing = entries.find((entry) => entry.id === id)
        if (!existing) throw new NamedMasterNotFoundError(masterLabel)
        if (
          entries.some(
            (entry) => entry.id !== id && nameKey(entry.name) === nameKey(input.name),
          )
        ) {
          throw new NamedMasterDuplicateNameError(masterLabel)
        }
        const updatedAt = new Date()
        try {
          await connection.execute(
            'UPDATE miscellaneous_receipt_item_master SET name = ?, updated_at = ? WHERE id = ?',
            [input.name, updatedAt, id],
          )
        } catch (error) {
          if (errorCode(error) === 'ER_DUP_ENTRY') throw new NamedMasterDuplicateNameError(masterLabel)
          throw error
        }
        return { ...existing, ...input, updatedAt: updatedAt.toISOString() }
      }),
    remove: (id) =>
      withMysqlTransaction(async (connection) => {
        const [result] = await connection.execute(
          'DELETE FROM miscellaneous_receipt_item_master WHERE id = ?',
          [id],
        )
        if (!('affectedRows' in result) || result.affectedRows !== 1) {
          throw new NamedMasterNotFoundError(masterLabel)
        }
      }).catch((error: unknown) => {
        if (errorCode(error) === 'ER_ROW_IS_REFERENCED_2') {
          throw new NamedMasterInUseError(masterLabel)
        }
        throw error
      }),
  }
}

export const miscellaneousReceiptItemsRepository = createNamedMasterRepository(
  'miscellaneous receipt item',
  'miscellaneous-receipt-items.json',
)
