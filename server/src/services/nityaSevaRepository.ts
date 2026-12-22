import { randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { PoolConnection } from 'mysql2/promise'
import type { NityaSeva, NityaSevaDetails } from '../models/nityaSeva.js'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'
import { resetMysqlNityaSevaTokenCounter } from './mysqlSequences.js'

type NityaSevaRow = RowDataPacket & {
  id: string
  seva_number: number | null
  deity_id: string
  seva_name: string
  amount: string | number
  token_prefix: string
  bhat_seva_payment: string | number
  actual_expense: string | number
  seva_to_god: string | number
  minimum_amount: string | number
  ledger_name: string
  is_amount_editable: number | boolean
  require_sevedar_details: number | boolean
  disable_seva_date: number | boolean
  is_capping: number | boolean
  link_with_inventory: number | boolean
  created_at: Date | string
  updated_at: Date | string
}

export class NityaSevaInUseError extends Error {
  constructor() {
    super('This Nitya Seva cannot be deleted because booking records are linked to it.')
    this.name = 'NityaSevaInUseError'
  }
}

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

function toIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid Nitya Seva date.')
  return date.toISOString()
}

function toNityaSeva(row: NityaSevaRow): NityaSeva {
  return {
    id: row.id,
    ...(row.seva_number === null ? {} : { sevaNumber: Number(row.seva_number) }),
    deityId: row.deity_id,
    sevaName: row.seva_name,
    amount: Number(row.amount),
    tokenPrefix: row.token_prefix,
    bhatSevaPayment: Number(row.bhat_seva_payment),
    actualExpense: Number(row.actual_expense),
    sevaToGod: Number(row.seva_to_god),
    minimumAmount: Number(row.minimum_amount),
    ledgerName: row.ledger_name,
    isAmountEditable: Boolean(row.is_amount_editable),
    requireSevedarDetails: Boolean(row.require_sevedar_details),
    disableSevaDate: Boolean(row.disable_seva_date),
    isCapping: Boolean(row.is_capping),
    linkWithInventory: Boolean(row.link_with_inventory),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

async function readNityaSevas(connection?: PoolConnection): Promise<NityaSeva[]> {
  const executor = connection ?? getMysqlPool()
  const [rows] = await executor.execute<NityaSevaRow[]>(
    `SELECT id, seva_number, deity_id, seva_name, amount, token_prefix, bhat_seva_payment,
       actual_expense, seva_to_god, minimum_amount, ledger_name, is_amount_editable,
       require_sevedar_details, disable_seva_date, is_capping, link_with_inventory,
       created_at, updated_at
     FROM nitya_sevas`,
  )
  return rows.map(toNityaSeva)
}

function assertNumberAvailable(records: NityaSeva[], sevaNumber: number, ownId?: string): void {
  if (records.some((record) => record.id !== ownId && record.sevaNumber === sevaNumber)) {
    throw new NityaSevaDuplicateNumberError(sevaNumber)
  }
}

export async function listNityaSevas(): Promise<NityaSeva[]> {
  return (await readNityaSevas()).sort(
    (left, right) =>
      (left.sevaNumber ?? Number.MAX_SAFE_INTEGER) - (right.sevaNumber ?? Number.MAX_SAFE_INTEGER) ||
      left.sevaName.localeCompare(right.sevaName),
  )
}

export async function isDeityUsedByNityaSeva(deityId: string): Promise<boolean> {
  const [rows] = await getMysqlPool().execute<Array<RowDataPacket & { record_count: number }>>(
    'SELECT COUNT(*) AS record_count FROM nitya_sevas WHERE deity_id = ?',
    [deityId],
  )
  return Number(rows[0]?.record_count ?? 0) > 0
}

export function addNityaSeva(
  input: NityaSevaDetails,
  deityExists: (deityId: string) => Promise<boolean>,
): Promise<NityaSeva> {
  return withMysqlTransaction(async (connection) => {
    if (!(await deityExists(input.deityId))) throw new NityaSevaDeityNotFoundError()
    const records = await readNityaSevas(connection)
    assertNumberAvailable(records, input.sevaNumber)
    const now = new Date()
    const seva: NityaSeva = {
      id: randomUUID(),
      ...input,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }
    try {
      await connection.execute(
        `INSERT INTO nitya_sevas
         (id, seva_number, deity_id, seva_name, amount, token_prefix, bhat_seva_payment,
          actual_expense, seva_to_god, minimum_amount, ledger_name, is_amount_editable,
          require_sevedar_details, disable_seva_date, is_capping, link_with_inventory,
          created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          seva.id, seva.sevaNumber ?? null, seva.deityId, seva.sevaName, seva.amount.toFixed(2),
          seva.tokenPrefix, seva.bhatSevaPayment.toFixed(2), seva.actualExpense.toFixed(2),
          seva.sevaToGod.toFixed(2), seva.minimumAmount.toFixed(2), seva.ledgerName,
          seva.isAmountEditable, seva.requireSevedarDetails, seva.disableSevaDate,
          seva.isCapping, seva.linkWithInventory, now, now,
        ],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') throw new NityaSevaDuplicateNumberError(input.sevaNumber)
      if (errorCode(error) === 'ER_NO_REFERENCED_ROW_2') throw new NityaSevaDeityNotFoundError()
      throw error
    }
    return seva
  })
}

export function editNityaSeva(
  id: string,
  update: NityaSevaDetails,
  deityExists: (deityId: string) => Promise<boolean>,
): Promise<NityaSeva> {
  return withMysqlTransaction(async (connection) => {
    const records = await readNityaSevas(connection)
    const existing = records.find((record) => record.id === id)
    if (!existing) throw new NityaSevaNotFoundError()
    if (!(await deityExists(update.deityId))) throw new NityaSevaDeityNotFoundError()
    assertNumberAvailable(records, update.sevaNumber, id)
    const updatedAt = new Date()
    try {
      await connection.execute(
        `UPDATE nitya_sevas SET seva_number = ?, deity_id = ?, seva_name = ?, amount = ?,
         token_prefix = ?, bhat_seva_payment = ?, actual_expense = ?, seva_to_god = ?,
         minimum_amount = ?, ledger_name = ?, is_amount_editable = ?,
         require_sevedar_details = ?, disable_seva_date = ?, is_capping = ?,
         link_with_inventory = ?, updated_at = ? WHERE id = ?`,
        [
          update.sevaNumber, update.deityId, update.sevaName, update.amount.toFixed(2),
          update.tokenPrefix, update.bhatSevaPayment.toFixed(2), update.actualExpense.toFixed(2),
          update.sevaToGod.toFixed(2), update.minimumAmount.toFixed(2), update.ledgerName,
          update.isAmountEditable, update.requireSevedarDetails, update.disableSevaDate,
          update.isCapping, update.linkWithInventory, updatedAt, id,
        ],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') throw new NityaSevaDuplicateNumberError(update.sevaNumber)
      if (errorCode(error) === 'ER_NO_REFERENCED_ROW_2') throw new NityaSevaDeityNotFoundError()
      throw error
    }
    return { ...existing, ...update, updatedAt: updatedAt.toISOString() }
  })
}

export function removeNityaSeva(id: string): Promise<void> {
  return withMysqlTransaction(async (connection) => {
    const [result] = await connection.execute('DELETE FROM nitya_sevas WHERE id = ?', [id])
    if (!('affectedRows' in result) || result.affectedRows !== 1) {
      throw new NityaSevaNotFoundError()
    }
  }).catch((error: unknown) => {
    if (errorCode(error) === 'ER_ROW_IS_REFERENCED_2') throw new NityaSevaInUseError()
    throw error
  })
}

export function resetNityaSevaTokenCounter(id: string): Promise<void> {
  return withMysqlTransaction(async (connection) => {
    const records = await readNityaSevas(connection)
    if (!records.some((record) => record.id === id)) throw new NityaSevaNotFoundError()
    await resetMysqlNityaSevaTokenCounter(connection, id)
  })
}
