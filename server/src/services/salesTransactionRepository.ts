import { createHash, randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { Pool, PoolConnection } from 'mysql2/promise'
import type {
  NewSalesTransaction,
  SalesTransaction,
  SalesTransactionItem,
  StoredSalesTransaction,
} from '../models/sales.js'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'
import { decryptSensitiveField, encryptSensitiveField } from '../utils/sensitiveData.js'
import { financialYearStartYear, issueMysqlReceiptNumber } from './mysqlSequences.js'
import { SalesValidationError } from '../validators/salesValidator.js'

type SalesJoinedRow = RowDataPacket & {
  receipt_id: string
  created_by_user_id: string | null
  cancelled_at: Date | string | null
  cancelled_by_user_id: string | null
  cancellation_reason: string | null
  receipt_number: string
  created_at: Date | string
  receipt_status: 'ACTIVE' | 'CANCELLED'
  payment_method: 'cash' | 'upi'
  bank_id: string | null
  bank_name_snapshot: string | null
  bank_account_ciphertext: Buffer | null
  bank_account_nonce: Buffer | null
  bank_account_auth_tag: Buffer | null
  bank_account_key_version: string | null
  taxable_amount: string | number
  gst_amount: string | number
  total_amount: string | number
  sales_item_id: string
  item_name_snapshot: string
  quantity: number
  unit_price: string | number
  gst_percent: string | number
  line_taxable_amount: string | number
  line_gst_amount: string | number
  line_total: string | number
}

type SalesItemRow = RowDataPacket & {
  id: string
  name: string
  price: string | number
  gst_percent: string | number
  is_active: number | boolean
}

type BankRow = RowDataPacket & {
  id: string
  bank_name: string
  branch: string
  account_ciphertext: Buffer
  account_nonce: Buffer
  account_auth_tag: Buffer
  account_key_version: string
  is_active: number | boolean
}

type IdempotencyRow = RowDataPacket & {
  receipt_id: string
  request_fingerprint: Buffer
}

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

function asIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid sales receipt date.')
  return date.toISOString()
}

function createRequestFingerprint(input: NewSalesTransaction): string {
  const canonicalInput = {
    paymentMethod: input.paymentMethod,
    ...(input.bankId ? { bankId: input.bankId } : {}),
    items: [...input.items].sort((left, right) => left.salesItemId.localeCompare(right.salesItemId)),
  }
  return createHash('sha256').update(JSON.stringify(canonicalInput)).digest('hex')
}

function paymentBankAccount(row: SalesJoinedRow): string | undefined {
  if (
    !row.bank_account_ciphertext ||
    !row.bank_account_nonce ||
    !row.bank_account_auth_tag ||
    !row.bank_account_key_version
  ) {
    return undefined
  }
  return decryptSensitiveField({
    ciphertext: row.bank_account_ciphertext,
    nonce: row.bank_account_nonce,
    authTag: row.bank_account_auth_tag,
    keyVersion: row.bank_account_key_version,
  })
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
    ...(transaction.bankAccountNumber ? { bankAccountNumber: transaction.bankAccountNumber } : {}),
    status: transaction.status ?? 'ACTIVE',
  }
}

async function readTransactions(executor: Pool | PoolConnection, receiptId?: string): Promise<StoredSalesTransaction[]> {
  const where = receiptId ? 'WHERE r.receipt_type = ? AND r.id = ?' : 'WHERE r.receipt_type = ?'
  const values = receiptId ? ['SAL', receiptId] : ['SAL']
  const [rows] = await executor.execute<SalesJoinedRow[]>(
    `SELECT r.id AS receipt_id, r.created_by_user_id, r.cancelled_at, r.cancelled_by_user_id,
       r.cancellation_reason, r.receipt_number, r.created_at, r.status AS receipt_status,
       s.payment_method, s.bank_id, s.bank_name_snapshot, s.bank_account_ciphertext,
       s.bank_account_nonce, s.bank_account_auth_tag, s.bank_account_key_version,
       r.total_amount, s.taxable_amount, s.gst_amount, i.sales_item_id, i.item_name_snapshot,
       i.quantity, i.unit_price, i.gst_percent, i.taxable_amount AS line_taxable_amount,
       i.gst_amount AS line_gst_amount, i.line_total
     FROM financial_receipts r
     JOIN sales_transactions s ON s.receipt_id = r.id
     JOIN sales_transaction_items i ON i.receipt_id = r.id
     ${where}
     ORDER BY r.created_at DESC, r.id, i.sales_item_id`,
    values,
  )
  const grouped = new Map<string, { transaction: StoredSalesTransaction; bank: SalesJoinedRow }>()
  for (const row of rows) {
    let entry = grouped.get(row.receipt_id)
    if (!entry) {
      const bankName = row.bank_name_snapshot ?? undefined
      const bankAccountNumber = paymentBankAccount(row)
      entry = {
        transaction: {
          id: row.receipt_id,
          ...(row.created_by_user_id ? { createdByUserId: row.created_by_user_id } : {}),
          ...(row.cancelled_at ? { cancelledAt: asIsoString(row.cancelled_at) } : {}),
          ...(row.cancelled_by_user_id ? { cancelledByUserId: row.cancelled_by_user_id } : {}),
          ...(row.cancellation_reason ? { cancellationReason: row.cancellation_reason } : {}),
          receiptNumber: row.receipt_number,
          createdAt: asIsoString(row.created_at),
          items: [],
          taxableAmountRupees: Number(row.taxable_amount),
          gstAmountRupees: Number(row.gst_amount),
          totalAmountRupees: Number(row.total_amount),
          paymentMethod: row.payment_method,
          ...(row.bank_id ? { bankId: row.bank_id } : {}),
          ...(bankName ? { bankName } : {}),
          ...(bankAccountNumber ? { bankAccountNumber } : {}),
          status: row.receipt_status,
          idempotencyKey: '',
          requestFingerprint: '',
        },
        bank: row,
      }
      grouped.set(row.receipt_id, entry)
    }
    const item: SalesTransactionItem = {
      salesItemId: row.sales_item_id,
      itemName: row.item_name_snapshot,
      quantity: Number(row.quantity),
      unitPriceRupees: Number(row.unit_price),
      gstPercent: Number(row.gst_percent),
      taxableRupees: Number(row.line_taxable_amount),
      gstRupees: Number(row.line_gst_amount),
      totalRupees: Number(row.line_total),
    }
    entry.transaction.items.push(item)
  }
  return [...grouped.values()].map(({ transaction }) => transaction)
}

export async function listSalesTransactions(): Promise<SalesTransaction[]> {
  return (await readTransactions(getMysqlPool())).map(toPublicTransaction)
}

export function createSalesTransaction(
  input: NewSalesTransaction,
  createdByUserId?: string,
): Promise<{ transaction: SalesTransaction; created: boolean }> {
  return withMysqlTransaction(async (connection) => {
    const fingerprint = createRequestFingerprint(input)
    const keyHash = createHash('sha256').update(input.idempotencyKey, 'utf8').digest()
    const [existingRows] = await connection.execute<IdempotencyRow[]>(
      `SELECT receipt_id, request_fingerprint FROM idempotency_requests
       WHERE operation_scope = 'sales' AND key_hash = ? FOR UPDATE`,
      [keyHash],
    )
    const existing = existingRows[0]
    if (existing) {
      if (!existing.request_fingerprint.equals(Buffer.from(fingerprint, 'hex'))) {
        throw new SalesTransactionConflictError()
      }
      const transactions = await readTransactions(connection, existing.receipt_id)
      const transaction = transactions[0]
      if (!transaction) throw new Error('The idempotency record references a missing sales transaction.')
      return { transaction: toPublicTransaction(transaction), created: false }
    }

    const itemIds = input.items.map((item) => item.salesItemId)
    const [salesRows] = await connection.execute<SalesItemRow[]>(
      `SELECT id, name, price, gst_percent, is_active
       FROM sales_items WHERE id IN (${itemIds.map(() => '?').join(', ')}) FOR UPDATE`,
      itemIds,
    )
    const salesItems = new Map(salesRows.map((item) => [item.id, item]))
    const itemDrafts: SalesTransactionItem[] = []
    let taxablePaiseTotal = 0
    let gstPaiseTotal = 0
    for (const { salesItemId, quantity } of input.items) {
      const salesItem = salesItems.get(salesItemId)
      if (!salesItem || !salesItem.is_active) {
        throw new SalesValidationError(
          'A selected sales item is no longer active. Refresh the list and try again.',
        )
      }
      const unitPricePaise = Math.round(Number(salesItem.price) * 100)
      const gstPercent = Number(salesItem.gst_percent)
      const taxablePaise = unitPricePaise * quantity
      const gstPaise = Math.round((taxablePaise * Math.round(gstPercent * 100)) / 10000)
      if (
        !Number.isSafeInteger(taxablePaise + gstPaise) ||
        !Number.isSafeInteger(taxablePaiseTotal + gstPaiseTotal + taxablePaise + gstPaise)
      ) {
        throw new SalesValidationError('The bill total is too large to process.')
      }
      taxablePaiseTotal += taxablePaise
      gstPaiseTotal += gstPaise
      itemDrafts.push({
        salesItemId: salesItem.id,
        itemName: salesItem.name,
        quantity,
        unitPriceRupees: unitPricePaise / 100,
        gstPercent,
        taxableRupees: taxablePaise / 100,
        gstRupees: gstPaise / 100,
        totalRupees: (taxablePaise + gstPaise) / 100,
      })
    }

    let bankId: string | undefined
    let bankName: string | undefined
    let bankAccountNumber: string | undefined
    if (input.bankId) {
      const [banks] = await connection.execute<BankRow[]>(
        `SELECT id, bank_name, branch, account_ciphertext, account_nonce,
           account_auth_tag, account_key_version, is_active
         FROM banks WHERE id = ? FOR UPDATE`,
        [input.bankId],
      )
      const bank = banks[0]
      if (!bank || !bank.is_active) {
        throw new SalesValidationError(
          'The selected bank is not available. Choose an active bank and try again.',
        )
      }
      bankId = bank.id
      bankName = `${bank.bank_name} – ${bank.branch}`
      bankAccountNumber = decryptSensitiveField({
        ciphertext: bank.account_ciphertext,
        nonce: bank.account_nonce,
        authTag: bank.account_auth_tag,
        keyVersion: bank.account_key_version,
      })
    }

    const createdAt = new Date()
    const receiptNumber = await issueMysqlReceiptNumber(connection, 'SAL', createdAt)
    const id = randomUUID()
    const totalPaise = taxablePaiseTotal + gstPaiseTotal
    await connection.execute(
      `INSERT INTO financial_receipts
       (id, receipt_type, receipt_number, financial_year_start, created_at, created_by_user_id,
        total_amount, status)
       VALUES (?, 'SAL', ?, ?, ?, ?, ?, 'ACTIVE')`,
      [
        id,
        receiptNumber,
        financialYearStartYear(createdAt),
        createdAt,
        createdByUserId ?? null,
        (totalPaise / 100).toFixed(2),
      ],
    )
    await connection.execute(
      `INSERT INTO idempotency_requests
       (operation_scope, key_hash, request_fingerprint, receipt_id, created_at)
       VALUES ('sales', ?, ?, ?, ?)`,
      [keyHash, Buffer.from(fingerprint, 'hex'), id, createdAt],
    )

    const accountSnapshot = bankAccountNumber ? encryptSensitiveField(bankAccountNumber) : undefined
    await connection.execute(
      `INSERT INTO sales_transactions
       (receipt_id, payment_method, bank_id, bank_name_snapshot, bank_account_ciphertext,
        bank_account_nonce, bank_account_auth_tag, bank_account_key_version, taxable_amount, gst_amount)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.paymentMethod,
        bankId ?? null,
        bankName ?? null,
        accountSnapshot?.ciphertext ?? null,
        accountSnapshot?.nonce ?? null,
        accountSnapshot?.authTag ?? null,
        accountSnapshot?.keyVersion ?? null,
        (taxablePaiseTotal / 100).toFixed(2),
        (gstPaiseTotal / 100).toFixed(2),
      ],
    )
    for (const item of itemDrafts) {
      await connection.execute(
        `INSERT INTO sales_transaction_items
         (receipt_id, sales_item_id, item_name_snapshot, quantity, unit_price, gst_percent,
          taxable_amount, gst_amount, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          item.salesItemId,
          item.itemName,
          item.quantity,
          item.unitPriceRupees.toFixed(2),
          item.gstPercent.toFixed(2),
          item.taxableRupees.toFixed(2),
          item.gstRupees.toFixed(2),
          item.totalRupees.toFixed(2),
        ],
      )
    }

    const stored: StoredSalesTransaction = {
      id,
      ...(createdByUserId ? { createdByUserId } : {}),
      idempotencyKey: input.idempotencyKey,
      requestFingerprint: fingerprint,
      receiptNumber,
      createdAt: createdAt.toISOString(),
      items: itemDrafts,
      taxableAmountRupees: taxablePaiseTotal / 100,
      gstAmountRupees: gstPaiseTotal / 100,
      totalAmountRupees: totalPaise / 100,
      paymentMethod: input.paymentMethod,
      ...(bankId ? { bankId, bankName, bankAccountNumber } : {}),
      status: 'ACTIVE',
    }
    return { transaction: toPublicTransaction(stored), created: true }
  })
}
