import { randomUUID } from 'node:crypto'
import type { NewSalesItem, SalesItem, SalesItemUpdate } from '../models/sales.js'
import {
  readJsonArray,
  salesItemsFilePath,
  salesTransactionsFilePath,
  serializeSalesWrite,
  writeJsonArray,
} from './salesStorage.js'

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

function isSalesItem(value: unknown): value is SalesItem {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  return (
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    typeof item.priceRupees === 'number' &&
    typeof item.gstPercent === 'number' &&
    typeof item.isActive === 'boolean' &&
    typeof item.createdAt === 'string' &&
    typeof item.updatedAt === 'string'
  )
}

function readItems(): Promise<SalesItem[]> {
  return readJsonArray(salesItemsFilePath, isSalesItem, 'sales items')
}

function sameName(left: string, right: string): boolean {
  return left.toLocaleLowerCase() === right.toLocaleLowerCase()
}

export async function listSalesItems(activeOnly = false): Promise<SalesItem[]> {
  const items = await readItems()
  return items
    .filter((item) => !activeOnly || item.isActive)
    .sort((left, right) => left.name.localeCompare(right.name))
}

export function createSalesItem(input: NewSalesItem): Promise<SalesItem> {
  return serializeSalesWrite(async () => {
    const items = await readItems()
    if (items.some((item) => sameName(item.name, input.name))) {
      throw new SalesItemDuplicateNameError()
    }

    const now = new Date().toISOString()
    const item: SalesItem = { id: randomUUID(), ...input, createdAt: now, updatedAt: now }
    await writeJsonArray(salesItemsFilePath, [...items, item])
    return item
  })
}

export function updateSalesItem(id: string, update: SalesItemUpdate): Promise<SalesItem> {
  return serializeSalesWrite(async () => {
    const items = await readItems()
    const index = items.findIndex((item) => item.id === id)
    if (index === -1) throw new SalesItemNotFoundError()

    if (
      update.name !== undefined &&
      items.some((item) => item.id !== id && sameName(item.name, update.name as string))
    ) {
      throw new SalesItemDuplicateNameError()
    }

    const updated: SalesItem = {
      ...items[index],
      ...update,
      updatedAt: new Date().toISOString(),
    }
    items[index] = updated
    await writeJsonArray(salesItemsFilePath, items)
    return updated
  })
}

export function deleteSalesItem(id: string): Promise<void> {
  return serializeSalesWrite(async () => {
    const items = await readItems()
    if (!items.some((item) => item.id === id)) throw new SalesItemNotFoundError()

    const transactions = await readJsonArray(
      salesTransactionsFilePath,
      (value): value is { items: Array<{ salesItemId: string }> } =>
        typeof value === 'object' && value !== null && Array.isArray((value as { items?: unknown }).items),
      'sales transactions',
    )
    if (transactions.some((transaction) => transaction.items.some((item) => item.salesItemId === id))) {
      throw new SalesItemInUseError()
    }

    await writeJsonArray(
      salesItemsFilePath,
      items.filter((item) => item.id !== id),
    )
  })
}
