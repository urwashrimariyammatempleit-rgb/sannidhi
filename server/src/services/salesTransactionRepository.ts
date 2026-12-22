import { createHash, randomUUID } from 'node:crypto'
import type {
  NewSalesTransaction,
  SalesTransaction,
  SalesTransactionItem,
  StoredSalesTransaction,
} from '../models/sales.js'
import { SalesValidationError } from '../validators/salesValidator.js'
import { listSalesItems } from './salesItemRepository.js'
import { resolvePaymentBank } from './paymentBank.js'
import { issueReceiptNumber } from './receiptNumberRepository.js'
import {
  readJsonArray,
  salesTransactionsFilePath,
  serializeSalesWrite,
  writeJsonArray,
} from './salesStorage.js'

export class SalesTransactionConflictError extends Error {
  constructor() {
    super('This bill request key was already used for a different sales bill.')
    this.name = 'SalesTransactionConflictError'
  }
}

export class SalesTransactionNotFoundError extends Error {
  constructor() {
    super('The sales transaction was not found.')
    this.name = 'SalesTransactionNotFoundError'
  }
}

function isTransactionItem(value: unknown): value is SalesTransactionItem {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  return (
    typeof item.salesItemId === 'string' &&
    typeof item.itemName === 'string' &&
    typeof item.quantity === 'number' &&
    typeof item.unitPriceRupees === 'number' &&
    typeof item.gstPercent === 'number' &&
    typeof item.taxableRupees === 'number' &&
    typeof item.gstRupees === 'number' &&
    typeof item.totalRupees === 'number'
  )
}

function isStoredTransaction(value: unknown): value is StoredSalesTransaction {
  if (typeof value !== 'object' || value === null) return false
  const transaction = value as Record<string, unknown>
  return (
    typeof transaction.id === 'string' &&
    typeof transaction.receiptNumber === 'string' &&
    typeof transaction.createdAt === 'string' &&
    Array.isArray(transaction.items) &&
    transaction.items.every(isTransactionItem) &&
    typeof transaction.taxableAmountRupees === 'number' &&
    typeof transaction.gstAmountRupees === 'number' &&
    typeof transaction.totalAmountRupees === 'number' &&
    (transaction.paymentMethod === 'cash' || transaction.paymentMethod === 'upi') &&
    typeof transaction.idempotencyKey === 'string' &&
    typeof transaction.requestFingerprint === 'string'
  )
}

function readTransactions(): Promise<StoredSalesTransaction[]> {
  return readJsonArray(salesTransactionsFilePath, isStoredTransaction, 'sales transactions')
}

function toPublicTransaction(transaction: StoredSalesTransaction): SalesTransaction {
  return {
    id: transaction.id,
    ...(transaction.createdByUserId ? { createdByUserId: transaction.createdByUserId } : {}),
    ...(transaction.cancelledAt ? { cancelledAt: transaction.cancelledAt } : {}),
    ...(transaction.cancelledByUserId ? { cancelledByUserId: transaction.cancelledByUserId } : {}),
    ...(transaction.cancellationReason ? { cancellationReason: transaction.cancellationReason } : {}),
    receiptNumber: transaction.receiptNumber,
    createdAt: transaction.createdAt,
    items: transaction.items,
    taxableAmountRupees: transaction.taxableAmountRupees,
    gstAmountRupees: transaction.gstAmountRupees,
    totalAmountRupees: transaction.totalAmountRupees,
    paymentMethod: transaction.paymentMethod,
    ...(transaction.bankId ? { bankId: transaction.bankId } : {}),
    ...(transaction.bankName ? { bankName: transaction.bankName } : {}),
    status: transaction.status ?? 'ACTIVE',
  }
}

function createRequestFingerprint(input: NewSalesTransaction): string {
  const canonicalInput = {
    paymentMethod: input.paymentMethod,
    ...(input.bankId ? { bankId: input.bankId } : {}),
    items: [...input.items].sort((left, right) => left.salesItemId.localeCompare(right.salesItemId)),
  }
  return createHash('sha256').update(JSON.stringify(canonicalInput)).digest('hex')
}

export async function listSalesTransactions(): Promise<SalesTransaction[]> {
  const transactions = await readTransactions()
  return transactions
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .map(toPublicTransaction)
}

export function createSalesTransaction(
  input: NewSalesTransaction,
  createdByUserId?: string,
): Promise<{ transaction: SalesTransaction; created: boolean }> {
  return serializeSalesWrite(async () => {
    const transactions = await readTransactions()
    const fingerprint = createRequestFingerprint(input)
    const existing = transactions.find(
      (transaction) => transaction.idempotencyKey === input.idempotencyKey,
    )
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) throw new SalesTransactionConflictError()
      return { transaction: toPublicTransaction(existing), created: false }
    }

    const salesItems = await listSalesItems()
    const paymentBank = await resolvePaymentBank(
      input.bankId,
      (message) => new SalesValidationError(message),
    )
    const itemById = new Map(salesItems.map((item) => [item.id, item]))
    let taxablePaiseTotal = 0
    let gstPaiseTotal = 0

    const items: SalesTransactionItem[] = input.items.map(({ salesItemId, quantity }) => {
      const salesItem = itemById.get(salesItemId)
      if (!salesItem || !salesItem.isActive) {
        throw new SalesValidationError(
          'A selected sales item is no longer active. Refresh the list and try again.',
        )
      }

      const unitPricePaise = Math.round(salesItem.priceRupees * 100)
      const taxablePaise = unitPricePaise * quantity
      const gstPaise = Math.round((taxablePaise * Math.round(salesItem.gstPercent * 100)) / 10000)
      if (
        !Number.isSafeInteger(taxablePaise + gstPaise) ||
        !Number.isSafeInteger(taxablePaiseTotal + gstPaiseTotal + taxablePaise + gstPaise)
      ) {
        throw new SalesValidationError('The bill total is too large to process.')
      }

      taxablePaiseTotal += taxablePaise
      gstPaiseTotal += gstPaise
      return {
        salesItemId: salesItem.id,
        itemName: salesItem.name,
        quantity,
        unitPriceRupees: unitPricePaise / 100,
        gstPercent: salesItem.gstPercent,
        taxableRupees: taxablePaise / 100,
        gstRupees: gstPaise / 100,
        totalRupees: (taxablePaise + gstPaise) / 100,
      }
    })

    const createdAt = new Date()
    const transaction: StoredSalesTransaction = {
      id: randomUUID(),
      ...(createdByUserId ? { createdByUserId } : {}),
      idempotencyKey: input.idempotencyKey,
      requestFingerprint: fingerprint,
      receiptNumber: await issueReceiptNumber('SAL', createdAt),
      createdAt: createdAt.toISOString(),
      items,
      taxableAmountRupees: taxablePaiseTotal / 100,
      gstAmountRupees: gstPaiseTotal / 100,
      totalAmountRupees: (taxablePaiseTotal + gstPaiseTotal) / 100,
      paymentMethod: input.paymentMethod,
      ...paymentBank,
      status: 'ACTIVE',
    }
    await writeJsonArray(salesTransactionsFilePath, [...transactions, transaction])
    return { transaction: toPublicTransaction(transaction), created: true }
  })
}
