import { randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { PoolConnection } from 'mysql2/promise'
import type { ShashwathaSeva, ShashwathaSevaDetails } from '../models/shashwathaSeva.js'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'

type ShashwathaSevaRow = RowDataPacket & {
  id: string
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

function toIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid Shashwatha Seva date.')
  return date.toISOString()
}

function toSeva(row: ShashwathaSevaRow): ShashwathaSeva {
  return {
    id: row.id,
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

async function readSevas(connection?: PoolConnection): Promise<ShashwathaSeva[]> {
  const executor = connection ?? getMysqlPool()
  const [rows] = await executor.execute<ShashwathaSevaRow[]>(
    `SELECT id, deity_id, seva_name, amount, token_prefix, bhat_seva_payment, actual_expense,
       seva_to_god, minimum_amount, ledger_name, is_amount_editable, require_sevedar_details,
       disable_seva_date, is_capping, link_with_inventory, created_at, updated_at
     FROM shashwatha_sevas`,
  )
  return rows.map(toSeva)
}

export async function listShashwathaSevas(): Promise<ShashwathaSeva[]> {
  return (await readSevas()).sort((left, right) => left.sevaName.localeCompare(right.sevaName))
}

export async function isDeityUsedByShashwathaSeva(deityId: string): Promise<boolean> {
  const [rows] = await getMysqlPool().execute<Array<RowDataPacket & { record_count: number }>>(
    'SELECT COUNT(*) AS record_count FROM shashwatha_sevas WHERE deity_id = ?',
    [deityId],
  )
  return Number(rows[0]?.record_count ?? 0) > 0
}

export function addShashwathaSeva(
  input: ShashwathaSevaDetails,
  deityExists: (deityId: string) => Promise<boolean>,
): Promise<ShashwathaSeva> {
  return withMysqlTransaction(async (connection) => {
    if (!(await deityExists(input.deityId))) throw new ShashwathaSevaDeityNotFoundError()
    const now = new Date()
    const seva: ShashwathaSeva = {
      id: randomUUID(),
      ...input,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }
    try {
      await connection.execute(
        `INSERT INTO shashwatha_sevas
         (id, deity_id, seva_name, amount, token_prefix, bhat_seva_payment, actual_expense,
          seva_to_god, minimum_amount, ledger_name, is_amount_editable, require_sevedar_details,
          disable_seva_date, is_capping, link_with_inventory, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          seva.id, seva.deityId, seva.sevaName, seva.amount.toFixed(2), seva.tokenPrefix,
          seva.bhatSevaPayment.toFixed(2), seva.actualExpense.toFixed(2), seva.sevaToGod.toFixed(2),
          seva.minimumAmount.toFixed(2), seva.ledgerName, seva.isAmountEditable,
          seva.requireSevedarDetails, seva.disableSevaDate, seva.isCapping,
          seva.linkWithInventory, now, now,
        ],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_NO_REFERENCED_ROW_2') throw new ShashwathaSevaDeityNotFoundError()
      throw error
    }
    return seva
  })
}

export function editShashwathaSeva(
  id: string,
  update: ShashwathaSevaDetails,
  deityExists: (deityId: string) => Promise<boolean>,
): Promise<ShashwathaSeva> {
  return withMysqlTransaction(async (connection) => {
    const existing = (await readSevas(connection)).find((record) => record.id === id)
    if (!existing) throw new ShashwathaSevaNotFoundError()
    if (!(await deityExists(update.deityId))) throw new ShashwathaSevaDeityNotFoundError()
    const updatedAt = new Date()
    try {
      await connection.execute(
        `UPDATE shashwatha_sevas SET deity_id = ?, seva_name = ?, amount = ?, token_prefix = ?,
         bhat_seva_payment = ?, actual_expense = ?, seva_to_god = ?, minimum_amount = ?,
         ledger_name = ?, is_amount_editable = ?, require_sevedar_details = ?,
         disable_seva_date = ?, is_capping = ?, link_with_inventory = ?, updated_at = ?
         WHERE id = ?`,
        [
          update.deityId, update.sevaName, update.amount.toFixed(2), update.tokenPrefix,
          update.bhatSevaPayment.toFixed(2), update.actualExpense.toFixed(2),
          update.sevaToGod.toFixed(2), update.minimumAmount.toFixed(2), update.ledgerName,
          update.isAmountEditable, update.requireSevedarDetails, update.disableSevaDate,
          update.isCapping, update.linkWithInventory, updatedAt, id,
        ],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_NO_REFERENCED_ROW_2') throw new ShashwathaSevaDeityNotFoundError()
      throw error
    }
    return { ...existing, ...update, updatedAt: updatedAt.toISOString() }
  })
}

export function removeShashwathaSeva(id: string): Promise<void> {
  return withMysqlTransaction(async (connection) => {
    const [result] = await connection.execute('DELETE FROM shashwatha_sevas WHERE id = ?', [id])
    if (!('affectedRows' in result) || result.affectedRows !== 1) {
      throw new ShashwathaSevaNotFoundError()
    }
  }).catch((error: unknown) => {
    if (errorCode(error) === 'ER_ROW_IS_REFERENCED_2') throw new ShashwathaSevaInUseError()
    throw error
  })
}
