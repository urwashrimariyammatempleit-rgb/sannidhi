import { createHash, randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { Pool, PoolConnection } from 'mysql2/promise'
import type {
  MiscellaneousReceipt,
  MiscellaneousReceiptItem,
  MiscellaneousReceiptPaymentStatus,
  NewMiscellaneousReceipt,
  StoredMiscellaneousReceipt,
} from '../models/miscellaneousReceipt.js'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'
import { decryptSensitiveField, encryptSensitiveField } from '../utils/sensitiveData.js'
import { MiscellaneousReceiptValidationError } from '../validators/miscellaneousReceiptValidator.js'
import { financialYearStartYear, issueMysqlReceiptNumber } from './mysqlSequences.js'
import { SevedarNotFoundError } from './sevedarRepository.js'

type MiscReceiptRow = RowDataPacket & {
  receipt_id: string
  created_by_user_id: string | null
  cancelled_at: Date | string | null
  cancelled_by_user_id: string | null
  cancellation_reason: string | null
  receipt_number: string
  created_at: Date | string
  receipt_status: 'ACTIVE' | 'CANCELLED'
  total_amount: string | number
  sevedar_id: string
  sevedar_first_name_snapshot: string
  sevedar_last_name_snapshot: string
  sevedar_mobile_snapshot: string
  sevedar_address_snapshot: string
  sevedar_pan_ciphertext: Buffer
  sevedar_pan_nonce: Buffer
  sevedar_pan_auth_tag: Buffer
  sevedar_pan_key_version: string
  sevedar_family_code_snapshot: string
  remarks: string
  payment_id: string | null
  payment_mode: string | null
  bank_id: string | null
  bank_name_snapshot: string | null
  bank_account_ciphertext: Buffer | null
  bank_account_nonce: Buffer | null
  bank_account_auth_tag: Buffer | null
  bank_account_key_version: string | null
  transaction_reference: string | null
  cheque_number: string | null
  cheque_date: Date | string | null
  payment_total: string | number | null
  amount_received: string | number | null
  balance_amount: string | number | null
  payment_status: string | null
  payment_created_at: Date | string | null
  item_id: string
  master_item_id: string
  item_name_snapshot: string
  income_head_snapshot: string
  item_amount: string | number
}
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
}
type MiscItemRow = RowDataPacket & {
  id: string
  name: string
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

export class MiscellaneousReceiptConflictError extends Error {
  constructor() {
    super('This receipt request key was already used for different receipt details.')
    this.name = 'MiscellaneousReceiptConflictError'
  }
}

export class MiscellaneousReceiptNotFoundError extends Error {
  constructor() {
    super('Miscellaneous receipt not found.')
    this.name = 'MiscellaneousReceiptNotFoundError'
  }
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

function asIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid miscellaneous receipt date.')
  return date.toISOString()
}

function requestFingerprint(input: NewMiscellaneousReceipt): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        sevedarId: input.sevedarId,
        remarks: input.remarks,
        paymentMode: input.paymentMode,
        bankId: input.bankId ?? null,
        ...(input.transactionReference ? { transactionReference: input.transactionReference } : {}),
        ...(input.chequeNumber ? { chequeNumber: input.chequeNumber } : {}),
        ...(input.chequeDate ? { chequeDate: input.chequeDate } : {}),
        amountReceivedRupees: input.amountReceivedRupees,
        items: input.items,
      }),
    )
    .digest('hex')
}

function statusFromBalance(balancePaise: number, amountReceivedPaise: number): MiscellaneousReceiptPaymentStatus {
  if (balancePaise === 0) return 'PAID'
  return amountReceivedPaise > 0 ? 'PARTIAL' : 'UNPAID'
}

function miscellaneousRowsToStored(rows: MiscReceiptRow[]): StoredMiscellaneousReceipt[] {
  const grouped = new Map<string, StoredMiscellaneousReceipt>()
  for (const row of rows) {
    let receipt = grouped.get(row.receipt_id)
    if (!receipt) {
      if (!row.payment_id || !row.payment_mode || row.payment_total === null ||
          row.amount_received === null || row.balance_amount === null ||
          !row.payment_status || !row.payment_created_at) {
        throw new Error('A miscellaneous receipt is missing its payment record.')
      }
      const bankAccountNumber =
        row.bank_account_ciphertext && row.bank_account_nonce &&
        row.bank_account_auth_tag && row.bank_account_key_version
          ? decryptSensitiveField({
              ciphertext: row.bank_account_ciphertext,
              nonce: row.bank_account_nonce,
              authTag: row.bank_account_auth_tag,
              keyVersion: row.bank_account_key_version,
            })
          : undefined
      receipt = {
        id: row.receipt_id,
        ...(row.created_by_user_id ? { createdByUserId: row.created_by_user_id } : {}),
        ...(row.cancelled_at ? { cancelledAt: asIsoString(row.cancelled_at) } : {}),
        ...(row.cancelled_by_user_id ? { cancelledByUserId: row.cancelled_by_user_id } : {}),
        ...(row.cancellation_reason ? { cancellationReason: row.cancellation_reason } : {}),
        status: row.receipt_status,
        receiptNumber: row.receipt_number,
        createdAt: asIsoString(row.created_at),
        sevedarId: row.sevedar_id,
        sevedar: {
          firstName: row.sevedar_first_name_snapshot,
          lastName: row.sevedar_last_name_snapshot,
          primaryMobile: row.sevedar_mobile_snapshot,
          address: row.sevedar_address_snapshot,
          panCardNumber: decryptSensitiveField({
            ciphertext: row.sevedar_pan_ciphertext,
            nonce: row.sevedar_pan_nonce,
            authTag: row.sevedar_pan_auth_tag,
            keyVersion: row.sevedar_pan_key_version,
          }),
          familyCode: row.sevedar_family_code_snapshot,
        },
        remarks: row.remarks,
        items: [],
        totalAmountRupees: Number(row.total_amount),
        payment: {
          id: row.payment_id,
          mode: row.payment_mode as StoredMiscellaneousReceipt['payment']['mode'],
          ...(row.bank_id ? { bankId: row.bank_id } : {}),
          ...(row.bank_name_snapshot ? { bankName: row.bank_name_snapshot } : {}),
          ...(bankAccountNumber ? { bankAccountNumber } : {}),
          ...(row.transaction_reference ? { transactionReference: row.transaction_reference } : {}),
          ...(row.cheque_number ? { chequeNumber: row.cheque_number } : {}),
          ...(row.cheque_date ? { chequeDate: asIsoString(row.cheque_date).slice(0, 10) } : {}),
          totalAmountRupees: Number(row.payment_total),
          amountReceivedRupees: Number(row.amount_received),
          balanceAmountRupees: Number(row.balance_amount),
          status: row.payment_status as MiscellaneousReceiptPaymentStatus,
          createdAt: asIsoString(row.payment_created_at),
        },
        idempotencyKey: '',
        requestFingerprint: '',
      }
      grouped.set(row.receipt_id, receipt)
    }
    receipt.items.push({
      id: row.item_id,
      itemId: row.master_item_id,
      itemName: row.item_name_snapshot,
      incomeHead: row.income_head_snapshot,
      amountRupees: Number(row.item_amount),
    })
  }
  return [...grouped.values()]
}

export async function readMiscellaneousReceipts(
  executor: Pool | PoolConnection = getMysqlPool(),
  receiptId?: string,
): Promise<StoredMiscellaneousReceipt[]> {
  const where = receiptId ? 'WHERE r.receipt_type = ? AND r.id = ?' : 'WHERE r.receipt_type = ?'
  const values = receiptId ? ['MR', receiptId] : ['MR']
  const [rows] = await executor.execute<MiscReceiptRow[]>(
    `SELECT r.id AS receipt_id, r.created_by_user_id, r.cancelled_at, r.cancelled_by_user_id,
       r.cancellation_reason, r.receipt_number, r.created_at, r.status AS receipt_status,
       r.total_amount, m.sevedar_id, m.sevedar_first_name_snapshot, m.sevedar_last_name_snapshot,
       m.sevedar_mobile_snapshot, m.sevedar_address_snapshot, m.sevedar_pan_ciphertext,
       m.sevedar_pan_nonce, m.sevedar_pan_auth_tag, m.sevedar_pan_key_version,
       m.sevedar_family_code_snapshot, m.remarks, p.id AS payment_id, p.mode AS payment_mode,
       p.bank_id, p.bank_name_snapshot, p.bank_account_ciphertext, p.bank_account_nonce,
       p.bank_account_auth_tag, p.bank_account_key_version, p.transaction_reference,
       p.cheque_number, p.cheque_date, p.total_amount AS payment_total, p.amount_received,
       p.balance_amount, p.payment_status, p.created_at AS payment_created_at,
       l.id AS item_id, l.item_id AS master_item_id, l.item_name_snapshot,
       l.income_head_snapshot, l.amount AS item_amount
     FROM financial_receipts r
     JOIN miscellaneous_receipts m ON m.receipt_id = r.id
     JOIN miscellaneous_receipt_lines l ON l.receipt_id = r.id
     LEFT JOIN receipt_payments p ON p.receipt_id = r.id
     ${where}
     ORDER BY r.created_at DESC, r.id, l.id`,
    values,
  )
  return miscellaneousRowsToStored(rows)
}

function toPublicReceipt(receipt: StoredMiscellaneousReceipt): MiscellaneousReceipt {
  const {
    idempotencyKey: _idempotencyKey,
    requestFingerprint: _requestFingerprint,
    ...publicReceipt
  } = receipt
  return publicReceipt
}

export async function listMiscellaneousReceipts(): Promise<MiscellaneousReceipt[]> {
  return (await readMiscellaneousReceipts()).map(toPublicReceipt)
}

export async function getMiscellaneousReceiptById(receiptId: string): Promise<MiscellaneousReceipt | undefined> {
  const receipt = (await readMiscellaneousReceipts(getMysqlPool(), receiptId))[0]
  return receipt ? toPublicReceipt(receipt) : undefined
}

export function createMiscellaneousReceipt(
  input: NewMiscellaneousReceipt,
  createdByUserId?: string,
): Promise<{ receipt: MiscellaneousReceipt; created: boolean }> {
  const fingerprint = requestFingerprint(input)
  const keyHash = createHash('sha256').update(input.idempotencyKey, 'utf8').digest()
  return withMysqlTransaction(async (connection) => {
    const [existingRows] = await connection.execute<IdempotencyRow[]>(
      `SELECT receipt_id, request_fingerprint FROM idempotency_requests
       WHERE operation_scope = 'miscellaneous' AND key_hash = ? FOR UPDATE`,
      [keyHash],
    )
    const existing = existingRows[0]
    if (existing) {
      if (!existing.request_fingerprint.equals(Buffer.from(fingerprint, 'hex'))) {
        throw new MiscellaneousReceiptConflictError()
      }
      const receipt = (await readMiscellaneousReceipts(connection, existing.receipt_id))[0]
      if (!receipt) throw new Error('The idempotency record references a missing miscellaneous receipt.')
      return { receipt: toPublicReceipt(receipt), created: false }
    }

    const [sevedarRows] = await connection.execute<SevedarRow[]>(
      `SELECT id, first_name, last_name, primary_mobile, address, pan_ciphertext, pan_nonce,
         pan_auth_tag, pan_key_version, family_code FROM sevedars WHERE id = ? FOR UPDATE`,
      [input.sevedarId],
    )
    const sevedarRow = sevedarRows[0]
    if (!sevedarRow) throw new SevedarNotFoundError()
    const sevedar = {
      id: sevedarRow.id,
      firstName: sevedarRow.first_name,
      lastName: sevedarRow.last_name,
      primaryMobile: sevedarRow.primary_mobile,
      address: sevedarRow.address,
      panCardNumber: decryptSensitiveField({
        ciphertext: sevedarRow.pan_ciphertext,
        nonce: sevedarRow.pan_nonce,
        authTag: sevedarRow.pan_auth_tag,
        keyVersion: sevedarRow.pan_key_version,
      }),
      familyCode: sevedarRow.family_code,
    }
    const itemIds = input.items.map((item) => item.itemId)
    const [masterRows] = await connection.execute<MiscItemRow[]>(
      `SELECT id, name FROM miscellaneous_receipt_item_master
       WHERE id IN (${itemIds.map(() => '?').join(', ')}) FOR UPDATE`,
      itemIds,
    )
    const masterById = new Map(masterRows.map((item) => [item.id, item]))
    let totalPaise = 0
    const items: MiscellaneousReceiptItem[] = input.items.map((inputItem, index) => {
      const master = masterById.get(inputItem.itemId)
      if (!master) {
        throw new MiscellaneousReceiptValidationError(`Receipt item for entry ${index + 1} no longer exists.`)
      }
      const amountPaise = Math.round(inputItem.amountRupees * 100)
      if (
        !Number.isSafeInteger(amountPaise) ||
        amountPaise < 1 ||
        !Number.isSafeInteger(totalPaise + amountPaise) ||
        totalPaise + amountPaise > 99999999999999
      ) {
        throw new MiscellaneousReceiptValidationError('The receipt total is too large to process.')
      }
      totalPaise += amountPaise
      return {
        id: randomUUID(),
        itemId: master.id,
        itemName: master.name,
        incomeHead: master.name,
        amountRupees: amountPaise / 100,
      }
    })
    const receivedPaise = Math.round(input.amountReceivedRupees * 100)
    if (!Number.isSafeInteger(receivedPaise) || receivedPaise > totalPaise) {
      throw new MiscellaneousReceiptValidationError('Amount received cannot exceed the total payment.')
    }
    const balancePaise = totalPaise - receivedPaise

    let bankId: string | null = null
    let bankName: string | null = null
    let bankAccountNumber: string | undefined
    if (input.bankId) {
      const [banks] = await connection.execute<BankRow[]>(
        `SELECT id, bank_name, branch, account_ciphertext, account_nonce, account_auth_tag,
           account_key_version, is_active FROM banks WHERE id = ? FOR UPDATE`,
        [input.bankId],
      )
      const bank = banks[0]
      if (!bank || !bank.is_active) {
        throw new MiscellaneousReceiptValidationError(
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
    const receiptNumber = await issueMysqlReceiptNumber(connection, 'MR', createdAt)
    const receiptId = randomUUID()
    const totalAmount = totalPaise / 100
    const amountReceived = receivedPaise / 100
    const balanceAmount = balancePaise / 100
    const paymentStatus = statusFromBalance(balancePaise, receivedPaise)
    await connection.execute(
      `INSERT INTO financial_receipts
       (id, receipt_type, receipt_number, financial_year_start, created_at, created_by_user_id,
        total_amount, status) VALUES (?, 'MR', ?, ?, ?, ?, ?, 'ACTIVE')`,
      [
        receiptId,
        receiptNumber,
        financialYearStartYear(createdAt),
        createdAt,
        createdByUserId ?? null,
        totalAmount.toFixed(2),
      ],
    )
    await connection.execute(
      `INSERT INTO idempotency_requests
       (operation_scope, key_hash, request_fingerprint, receipt_id, created_at)
       VALUES ('miscellaneous', ?, ?, ?, ?)`,
      [keyHash, Buffer.from(fingerprint, 'hex'), receiptId, createdAt],
    )
    const encryptedPan = encryptSensitiveField(sevedar.panCardNumber)
    await connection.execute(
      `INSERT INTO miscellaneous_receipts
       (receipt_id, sevedar_id, sevedar_first_name_snapshot, sevedar_last_name_snapshot,
        sevedar_mobile_snapshot, sevedar_address_snapshot, sevedar_pan_ciphertext,
        sevedar_pan_nonce, sevedar_pan_auth_tag, sevedar_pan_key_version,
        sevedar_family_code_snapshot, remarks)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        receiptId,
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
        input.remarks,
      ],
    )
    for (const item of items) {
      await connection.execute(
        `INSERT INTO miscellaneous_receipt_lines
         (id, receipt_id, item_id, item_name_snapshot, income_head_snapshot, amount)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          item.id,
          receiptId,
          item.itemId,
          item.itemName,
          item.incomeHead,
          item.amountRupees.toFixed(2),
        ],
      )
    }
    const encryptedBank = bankAccountNumber ? encryptSensitiveField(bankAccountNumber) : undefined
    const paymentId = randomUUID()
    const chequeDate = input.chequeDate ?? null
    await connection.execute(
      `INSERT INTO receipt_payments
       (id, receipt_id, mode, bank_id, bank_name_snapshot, bank_account_ciphertext,
        bank_account_nonce, bank_account_auth_tag, bank_account_key_version, transaction_reference,
        cheque_number, cheque_date, total_amount, amount_received, balance_amount, payment_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        paymentId,
        receiptId,
        input.paymentMode,
        bankId,
        bankName,
        encryptedBank?.ciphertext ?? null,
        encryptedBank?.nonce ?? null,
        encryptedBank?.authTag ?? null,
        encryptedBank?.keyVersion ?? null,
        input.transactionReference ?? null,
        input.chequeNumber ?? null,
        chequeDate,
        totalAmount.toFixed(2),
        amountReceived.toFixed(2),
        balanceAmount.toFixed(2),
        paymentStatus,
        createdAt,
      ],
    )

    const receipt: StoredMiscellaneousReceipt = {
      id: receiptId,
      ...(createdByUserId ? { createdByUserId } : {}),
      status: 'ACTIVE',
      receiptNumber,
      createdAt: createdAt.toISOString(),
      sevedarId: sevedar.id,
      sevedar: {
        firstName: sevedar.firstName,
        lastName: sevedar.lastName,
        primaryMobile: sevedar.primaryMobile,
        address: sevedar.address,
        panCardNumber: sevedar.panCardNumber,
        familyCode: sevedar.familyCode,
      },
      remarks: input.remarks,
      items,
      totalAmountRupees: totalAmount,
      payment: {
        id: paymentId,
        mode: input.paymentMode,
        ...(bankId ? { bankId } : {}),
        ...(bankName ? { bankName } : {}),
        ...(bankAccountNumber ? { bankAccountNumber } : {}),
        ...(input.transactionReference ? { transactionReference: input.transactionReference } : {}),
        ...(input.chequeNumber ? { chequeNumber: input.chequeNumber } : {}),
        ...(input.chequeDate ? { chequeDate: input.chequeDate } : {}),
        totalAmountRupees: totalAmount,
        amountReceivedRupees: amountReceived,
        balanceAmountRupees: balanceAmount,
        status: paymentStatus,
        createdAt: createdAt.toISOString(),
      },
      idempotencyKey: input.idempotencyKey,
      requestFingerprint: fingerprint,
    }
    return { receipt: toPublicReceipt(receipt), created: true }
  }).catch(async (error: unknown) => {
    if (errorCode(error) !== 'ER_DUP_ENTRY') throw error
    const [rows] = await getMysqlPool().execute<IdempotencyRow[]>(
      `SELECT receipt_id, request_fingerprint FROM idempotency_requests
       WHERE operation_scope = 'miscellaneous' AND key_hash = ?`,
      [keyHash],
    )
    const existing = rows[0]
    if (!existing) throw error
    if (!existing.request_fingerprint.equals(Buffer.from(fingerprint, 'hex'))) {
      throw new MiscellaneousReceiptConflictError()
    }
    const receipt = (await readMiscellaneousReceipts(getMysqlPool(), existing.receipt_id))[0]
    if (!receipt) throw new Error('The idempotency record references a missing miscellaneous receipt.')
    return { receipt: toPublicReceipt(receipt), created: false }
  })
}
