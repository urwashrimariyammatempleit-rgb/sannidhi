import { randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { PoolConnection } from 'mysql2/promise'
import type { NewSalesItem, SalesItem, SalesItemUpdate } from '../models/sales.js'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'

type SalesItemRow = RowDataPacket & {
  id: string
  name: string
  price: string | number
  gst_percent: string | number
  is_active: number | boolean
  created_at: Date | string
  updated_at: Date | string
}

export class SalesItemNotFoundError extends Error {
  constructor() {
    super('The sales item was not found.')
    this.name = 'SalesItemNotFoundError'
  }
}

export class SalesItemDuplicateNameError extends Error {
  constructor() {
    super('A sales item with this name already exists.')
    this.name = 'SalesItemDuplicateNameError'
  }
}

export class SalesItemInUseError extends Error {
  constructor() {
    super('This sales item has billing transactions and cannot be deleted. Deactivate it instead.')
    this.name = 'SalesItemInUseError'
  }
}

function sameName(left: string, right: string): boolean {
  return left.toLocaleLowerCase() === right.toLocaleLowerCase()
}

function asIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid sales item date.')
  return date.toISOString()
}

function toSalesItem(row: SalesItemRow): SalesItem {
  return {
    id: row.id,
    name: row.name,
    priceRupees: Number(row.price),
    gstPercent: Number(row.gst_percent),
    isActive: Boolean(row.is_active),
    createdAt: asIsoString(row.created_at),
    updatedAt: asIsoString(row.updated_at),
  }
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

async function readItems(connection?: PoolConnection): Promise<SalesItem[]> {
  const executor = connection ?? getMysqlPool()
  const [rows] = await executor.execute<SalesItemRow[]>(
    'SELECT id, name, price, gst_percent, is_active, created_at, updated_at FROM sales_items',
  )
  return rows.map(toSalesItem)
}

export async function listSalesItems(activeOnly = false): Promise<SalesItem[]> {
  return (await readItems())
    .filter((item) => !activeOnly || item.isActive)
    .sort((left, right) => left.name.localeCompare(right.name))
}

export function createSalesItem(input: NewSalesItem): Promise<SalesItem> {
  return withMysqlTransaction(async (connection) => {
    const items = await readItems(connection)
    if (items.some((item) => sameName(item.name, input.name))) {
      throw new SalesItemDuplicateNameError()
    }

    const now = new Date()
    const item: SalesItem = {
      id: randomUUID(),
      ...input,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }
    try {
      await connection.execute(
        `INSERT INTO sales_items (id, name, price, gst_percent, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [item.id, item.name, item.priceRupees.toFixed(2), item.gstPercent.toFixed(2), item.isActive, now, now],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') throw new SalesItemDuplicateNameError()
      throw error
    }
    return item
  })
}

export function updateSalesItem(id: string, update: SalesItemUpdate): Promise<SalesItem> {
  return withMysqlTransaction(async (connection) => {
    const items = await readItems(connection)
    const existing = items.find((item) => item.id === id)
    if (!existing) throw new SalesItemNotFoundError()
    const newName = update.name
    if (
      newName !== undefined &&
      items.some((item) => item.id !== id && sameName(item.name, newName))
    ) {
      throw new SalesItemDuplicateNameError()
    }

    const updated: SalesItem = { ...existing, ...update, updatedAt: new Date().toISOString() }
    try {
      await connection.execute(
        `UPDATE sales_items SET name = ?, price = ?, gst_percent = ?, is_active = ?, updated_at = ?
         WHERE id = ?`,
        [
          updated.name,
          updated.priceRupees.toFixed(2),
          updated.gstPercent.toFixed(2),
          updated.isActive,
          new Date(updated.updatedAt),
          id,
        ],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') throw new SalesItemDuplicateNameError()
      throw error
    }
    return updated
  })
}

export function deleteSalesItem(id: string): Promise<void> {
  return withMysqlTransaction(async (connection) => {
    const [result] = await connection.execute('DELETE FROM sales_items WHERE id = ?', [id])
    if (!('affectedRows' in result) || result.affectedRows !== 1) {
      throw new SalesItemNotFoundError()
    }
  }).catch((error: unknown) => {
    if (errorCode(error) === 'ER_ROW_IS_REFERENCED_2') throw new SalesItemInUseError()
    throw error
  })
}
