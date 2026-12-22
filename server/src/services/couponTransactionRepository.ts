import { createHash, randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { Pool, PoolConnection } from 'mysql2/promise'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'
import type {
  CouponTransaction,
  CouponTransactionItem,
  NewCouponTransaction,
  StoredCouponTransaction,
} from '../models/couponTransaction.js'
import { decryptSensitiveField, encryptSensitiveField } from '../utils/sensitiveData.js'
import { financialYearStartYear, issueMysqlReceiptNumber, reserveMysqlCouponUnitNumbers } from './mysqlSequences.js'
import { CouponTransactionValidationError } from '../validators/couponTransactionValidator.js'

type CouponTransactionRow = RowDataPacket & {
  receipt_id: string
  created_by_user_id: string | null
  cancelled_at: Date | string | null
  cancelled_by_user_id: string | null
  cancellation_reason: string | null
  receipt_number: string
  created_at: Date | string
  receipt_status: 'ACTIVE' | 'CANCELLED'
  total_amount: string | number
  payment_method: 'cash' | 'upi'
  bank_id: string | null
  bank_name_snapshot: string | null
  bank_account_ciphertext: Buffer | null
  bank_account_nonce: Buffer | null
  bank_account_auth_tag: Buffer | null
  bank_account_key_version: string | null
  coupon_id: string
  coupon_name_snapshot: string
  group_name_snapshot: string | null
  quantity: number
  unit_price: string | number
  line_total: string | number
  serial_number: string | null
}
type CouponRow = RowDataPacket & {
  id: string
  serial_prefix: string
  name_kn: string
  group_name: string | null
  rate: string | number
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

export class CouponTransactionConflictError extends Error {
  constructor() {
    super('This payment request key was already used for a different payment.')
    this.name = 'CouponTransactionConflictError'
  }
}

export class CouponTransactionNotFoundError extends Error {
  constructor() {
    super('The coupon transaction was not found.')
    this.name = 'CouponTransactionNotFoundError'
  }
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

function asIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid coupon receipt date.')
  return date.toISOString()
}

function paymentBankAccount(row: CouponTransactionRow): string | undefined {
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

function toPublicTransaction(transaction: StoredCouponTransaction): CouponTransaction {
  return {
    id: transaction.id,
    ...(transaction.createdByUserId ? { createdByUserId: transaction.createdByUserId } : {}),
    ...(transaction.cancelledAt ? { cancelledAt: transaction.cancelledAt } : {}),
    ...(transaction.cancelledByUserId ? { cancelledByUserId: transaction.cancelledByUserId } : {}),
    ...(transaction.cancellationReason ? { cancellationReason: transaction.cancellationReason } : {}),
    receiptNumber: transaction.receiptNumber,
    createdAt: transaction.createdAt,
    items: transaction.items,
    totalAmountRupees: transaction.totalAmountRupees,
    paymentMethod: transaction.paymentMethod,
    bankId: transaction.bankId ?? null,
    ...(transaction.bankName ? { bankName: transaction.bankName } : {}),
    ...(transaction.bankAccountNumber ? { bankAccountNumber: transaction.bankAccountNumber } : {}),
    status: transaction.status ?? 'ACTIVE',
  }
}

function createRequestFingerprint(input: NewCouponTransaction): string {
  const canonicalInput = {
    paymentMethod: input.paymentMethod,
    ...(input.bankId ? { bankId: input.bankId } : {}),
    items: [...input.items].sort((left, right) => left.couponId.localeCompare(right.couponId)),
  }
  return createHash('sha256').update(JSON.stringify(canonicalInput)).digest('hex')
}

function couponTransactionFromRows(rows: CouponTransactionRow[]): StoredCouponTransaction[] {
  const grouped = new Map<string, { transaction: StoredCouponTransaction; items: Map<string, CouponTransactionItem> }>()
  for (const row of rows) {
    let group = grouped.get(row.receipt_id)
    if (!group) {
      const bankAccountNumber = paymentBankAccount(row)
      group = {
        transaction: {
          id: row.receipt_id,
          ...(row.created_by_user_id ? { createdByUserId: row.created_by_user_id } : {}),
          ...(row.cancelled_at ? { cancelledAt: asIsoString(row.cancelled_at) } : {}),
          ...(row.cancelled_by_user_id ? { cancelledByUserId: row.cancelled_by_user_id } : {}),
          ...(row.cancellation_reason ? { cancellationReason: row.cancellation_reason } : {}),
          receiptNumber: row.receipt_number,
          createdAt: asIsoString(row.created_at),
          items: [],
          totalAmountRupees: Number(row.total_amount),
          paymentMethod: row.payment_method,
          bankId: row.bank_id,
          ...(row.bank_name_snapshot ? { bankName: row.bank_name_snapshot } : {}),
          ...(bankAccountNumber ? { bankAccountNumber } : {}),
          status: row.receipt_status,
          idempotencyKey: '',
          requestFingerprint: '',
        },
        items: new Map(),
      }
      grouped.set(row.receipt_id, group)
    }
    let item = group.items.get(row.coupon_id)
    if (!item) {
      item = {
        couponId: row.coupon_id,
        couponName: row.coupon_name_snapshot,
        groupName: row.group_name_snapshot,
        quantity: Number(row.quantity),
        unitPriceRupees: Number(row.unit_price),
        totalRupees: Number(row.line_total),
        couponNumbers: [],
      }
      group.items.set(row.coupon_id, item)
    }
    if (row.serial_number) item.couponNumbers?.push(row.serial_number)
  }
  return [...grouped.values()].map(({ transaction, items }) => {
    transaction.items = [...items.values()]
    return transaction
  })
}

async function readTransactions(
  executor: Pool | PoolConnection,
  receiptId?: string,
): Promise<StoredCouponTransaction[]> {
  const where = receiptId ? 'WHERE r.receipt_type = ? AND r.id = ?' : 'WHERE r.receipt_type = ?'
  const values = receiptId ? ['CP', receiptId] : ['CP']
  const [rows] = await executor.execute<CouponTransactionRow[]>(
    `SELECT r.id AS receipt_id, r.created_by_user_id, r.cancelled_at, r.cancelled_by_user_id,
       r.cancellation_reason, r.receipt_number, r.created_at, r.status AS receipt_status,
       r.total_amount, ct.payment_method, ct.bank_id, p.bank_name_snapshot,
       p.bank_account_ciphertext, p.bank_account_nonce, p.bank_account_auth_tag,
       p.bank_account_key_version, i.coupon_id, i.coupon_name_snapshot, i.group_name_snapshot,
       i.quantity, i.unit_price, i.line_total, u.serial_number
     FROM financial_receipts r
     JOIN coupon_transactions ct ON ct.receipt_id = r.id
     JOIN coupon_transaction_items i ON i.receipt_id = r.id
     LEFT JOIN receipt_payments p ON p.receipt_id = r.id
     LEFT JOIN coupon_unit_serials u ON u.receipt_id = r.id AND u.coupon_id = i.coupon_id
     ${where}
     ORDER BY r.created_at DESC, r.id, i.coupon_id, u.sequence_number`,
    values,
  )
  return couponTransactionFromRows(rows)
}

export async function listCouponTransactions(): Promise<CouponTransaction[]> {
  return (await readTransactions(getMysqlPool())).map(toPublicTransaction)
}

async function getIdempotentTransaction(
  executor: Pool | PoolConnection,
  keyHash: Buffer,
  fingerprint: string,
): Promise<CouponTransaction | undefined> {
  const [rows] = await executor.execute<IdempotencyRow[]>(
    `SELECT receipt_id, request_fingerprint FROM idempotency_requests
     WHERE operation_scope = 'coupon' AND key_hash = ?`,
    [keyHash],
  )
  const idempotency = rows[0]
  if (!idempotency) return undefined
  if (!idempotency.request_fingerprint.equals(Buffer.from(fingerprint, 'hex'))) {
    throw new CouponTransactionConflictError()
  }
  const transaction = (await readTransactions(executor, idempotency.receipt_id))[0]
  if (!transaction) throw new Error('The idempotency record references a missing coupon transaction.')
  return toPublicTransaction(transaction)
}

export async function createCouponTransaction(
  input: NewCouponTransaction,
  createdByUserId?: string,
): Promise<{ transaction: CouponTransaction; created: boolean }> {
  const fingerprint = createRequestFingerprint(input)
  const keyHash = createHash('sha256').update(input.idempotencyKey, 'utf8').digest()
  try {
    return await withMysqlTransaction(async (connection) => {
      const [existingRows] = await connection.execute<IdempotencyRow[]>(
        `SELECT receipt_id, request_fingerprint FROM idempotency_requests
         WHERE operation_scope = 'coupon' AND key_hash = ? FOR UPDATE`,
        [keyHash],
      )
      const existing = existingRows[0]
      if (existing) {
        if (!existing.request_fingerprint.equals(Buffer.from(fingerprint, 'hex'))) {
          throw new CouponTransactionConflictError()
        }
        const transaction = (await readTransactions(connection, existing.receipt_id))[0]
        if (!transaction) throw new Error('The idempotency record references a missing coupon transaction.')
        return { transaction: toPublicTransaction(transaction), created: false }
      }

      const couponIds = input.items.map((item) => item.couponId)
      const [couponRows] = await connection.execute<CouponRow[]>(
        `SELECT c.id, c.serial_prefix, c.name_kn, g.name AS group_name, c.rate, c.is_active
         FROM coupons c LEFT JOIN coupon_groups g ON g.id = c.group_id
         WHERE c.id IN (${couponIds.map(() => '?').join(', ')}) FOR UPDATE`,
        couponIds,
      )
      const coupons = new Map(couponRows.map((coupon) => [coupon.id, coupon]))
      const itemDrafts: Array<{
        couponId: string
        couponName: string
        groupName: string | null
        quantity: number
        unitPricePaise: number
        totalPaise: number
        prefix: string
      }> = []
      let totalPaise = 0
      for (const item of input.items) {
        const coupon = coupons.get(item.couponId)
        if (!coupon || !coupon.is_active) {
          throw new CouponTransactionValidationError(
            'A selected coupon is no longer active. Refresh the coupon list and try again.',
          )
        }
        const unitPricePaise = Math.round(Number(coupon.rate) * 100)
        const lineTotalPaise = unitPricePaise * item.quantity
        if (
          !Number.isSafeInteger(unitPricePaise) ||
          unitPricePaise < 0 ||
          !Number.isSafeInteger(lineTotalPaise) ||
          lineTotalPaise > 99999999999999 ||
          !Number.isSafeInteger(totalPaise + lineTotalPaise) ||
          totalPaise + lineTotalPaise > 99999999999999
        ) {
          throw new CouponTransactionValidationError('The payment total is too large to process.')
        }
        totalPaise += lineTotalPaise
        itemDrafts.push({
          couponId: coupon.id,
          couponName: coupon.name_kn,
          groupName: coupon.group_name,
          quantity: item.quantity,
          unitPricePaise,
          totalPaise: lineTotalPaise,
          prefix: coupon.serial_prefix,
        })
      }

      let bankId: string | null = null
      let bankName: string | null = null
      let bankAccountNumber: string | undefined
      if (input.bankId) {
        const [banks] = await connection.execute<BankRow[]>(
          `SELECT id, bank_name, branch, account_ciphertext, account_nonce,
             account_auth_tag, account_key_version, is_active FROM banks WHERE id = ? FOR UPDATE`,
          [input.bankId],
        )
        const bank = banks[0]
        if (!bank || !bank.is_active) {
          throw new CouponTransactionValidationError(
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
      const receiptNumber = await issueMysqlReceiptNumber(connection, 'CP', createdAt)
      const id = randomUUID()
      await connection.execute(
        `INSERT INTO financial_receipts
         (id, receipt_type, receipt_number, financial_year_start, created_at, created_by_user_id,
          total_amount, status)
         VALUES (?, 'CP', ?, ?, ?, ?, ?, 'ACTIVE')`,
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
         VALUES ('coupon', ?, ?, ?, ?)`,
        [keyHash, Buffer.from(fingerprint, 'hex'), id, createdAt],
      )
      await connection.execute(
        'INSERT INTO coupon_transactions (receipt_id, payment_method, bank_id) VALUES (?, ?, ?)',
        [id, input.paymentMethod, bankId],
      )
      const bankSnapshot = bankAccountNumber ? encryptSensitiveField(bankAccountNumber) : undefined
      await connection.execute(
        `INSERT INTO receipt_payments
         (id, receipt_id, mode, bank_id, bank_name_snapshot, bank_account_ciphertext,
          bank_account_nonce, bank_account_auth_tag, bank_account_key_version, total_amount,
          amount_received, balance_amount, payment_status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '0.00', 'PAID', ?)`,
        [
          randomUUID(),
          id,
          input.paymentMethod,
          bankId,
          bankName,
          bankSnapshot?.ciphertext ?? null,
          bankSnapshot?.nonce ?? null,
          bankSnapshot?.authTag ?? null,
          bankSnapshot?.keyVersion ?? null,
          (totalPaise / 100).toFixed(2),
          (totalPaise / 100).toFixed(2),
          createdAt,
        ],
      )
      const transactionItems: CouponTransactionItem[] = []
      for (const item of itemDrafts) {
        await connection.execute(
          `INSERT INTO coupon_transaction_items
           (receipt_id, coupon_id, coupon_name_snapshot, group_name_snapshot,
            quantity, unit_price, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            item.couponId,
            item.couponName,
            item.groupName,
            item.quantity,
            (item.unitPricePaise / 100).toFixed(2),
            (item.totalPaise / 100).toFixed(2),
          ],
        )
        const serialNumbers = await reserveMysqlCouponUnitNumbers(connection, item.prefix, item.quantity)
        for (const serialNumber of serialNumbers) {
          const sequenceNumber = Number(serialNumber.slice(item.prefix.length + 1))
          await connection.execute(
            `INSERT INTO coupon_unit_serials
             (serial_number, coupon_prefix, sequence_number, coupon_id, receipt_id)
             VALUES (?, ?, ?, ?, ?)`,
            [serialNumber, item.prefix, sequenceNumber, item.couponId, id],
          )
        }
        transactionItems.push({
          couponId: item.couponId,
          couponName: item.couponName,
          groupName: item.groupName,
          quantity: item.quantity,
          unitPriceRupees: item.unitPricePaise / 100,
          totalRupees: item.totalPaise / 100,
          couponNumbers: serialNumbers,
        })
      }
      const transaction: StoredCouponTransaction = {
        id,
        ...(createdByUserId ? { createdByUserId } : {}),
        idempotencyKey: input.idempotencyKey,
        requestFingerprint: fingerprint,
        receiptNumber,
        createdAt: createdAt.toISOString(),
        items: transactionItems,
        totalAmountRupees: totalPaise / 100,
        paymentMethod: input.paymentMethod,
        bankId,
        ...(bankName ? { bankName } : {}),
        ...(bankAccountNumber ? { bankAccountNumber } : {}),
        status: 'ACTIVE',
      }
      return { transaction: toPublicTransaction(transaction), created: true }
    })
  } catch (error) {
    if (errorCode(error) !== 'ER_DUP_ENTRY') throw error
    const transaction = await getIdempotentTransaction(getMysqlPool(), keyHash, fingerprint)
    if (transaction) return { transaction, created: false }
    throw error
  }
}

export async function cancelCouponTransaction(
  transactionId: string,
  cancelledByUserId: string,
  reason: string,
): Promise<CouponTransaction> {
  return withMysqlTransaction(async (connection) => {
    const transactions = await readTransactions(connection, transactionId)
    const transaction = transactions[0]
    if (!transaction) throw new CouponTransactionNotFoundError()
    if (transaction.status === 'CANCELLED') return toPublicTransaction(transaction)

    const cancelledAt = new Date()
    const cancellationReason = reason.trim() || 'Cancelled from ERP report'
    await connection.execute(
      `UPDATE financial_receipts SET status = 'CANCELLED', cancelled_at = ?,
       cancelled_by_user_id = ?, cancellation_reason = ? WHERE id = ? AND status = 'ACTIVE'`,
      [cancelledAt, cancelledByUserId, cancellationReason, transactionId],
    )
    await connection.execute(
      `INSERT INTO receipt_cancellation_events
       (receipt_id, cancelled_by_user_id, cancelled_at, reason) VALUES (?, ?, ?, ?)`,
      [transactionId, cancelledByUserId, cancelledAt, cancellationReason],
    )
    return toPublicTransaction({
      ...transaction,
      status: 'CANCELLED',
      cancelledAt: cancelledAt.toISOString(),
      cancelledByUserId,
      cancellationReason,
    })
  })
}
