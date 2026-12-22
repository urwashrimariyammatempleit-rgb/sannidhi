import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ExecuteValues, RowDataPacket } from 'mysql2'
import type { PoolConnection } from 'mysql2/promise'
import { closeMysqlPool, getMysqlPool, withMysqlTransaction } from '../config/mysql.js'
import { decryptSensitiveField, encryptSensitiveField } from '../utils/sensitiveData.js'
import {
  asPaise,
  decimalRupees,
  isRecord,
  jsonFiles,
  optionalNumber,
  optionalString,
  requiredArray,
  requiredNumber,
  requiredString,
  resolveJsonMigrationSource,
  summarizeSource,
  type JsonMigrationFile,
  type JsonMigrationSource,
  type JsonRecord,
} from './jsonMigrationData.js'

type CountRow = RowDataPacket & { record_count: number | string }
type ReceiptAggregateRow = RowDataPacket & {
  receipt_type: string
  record_count: number | string
  total_paise: number | string
}

type ReceiptModule = {
  file: JsonMigrationFile
  type: string
  lineTable?: string
  lineCollection?: string
  idempotencyScope: string
}

const receiptModules: ReceiptModule[] = [
  { file: 'coupon-transactions.json', type: 'CP', lineTable: 'coupon_transaction_items', lineCollection: 'items', idempotencyScope: 'coupon' },
  { file: 'nitya-seva-bookings.json', type: 'NS', lineTable: 'nitya_seva_booking_items', lineCollection: 'items', idempotencyScope: 'nitya' },
  { file: 'shashwatha-seva-bookings.json', type: 'SHW', lineTable: 'shashwatha_seva_booking_items', lineCollection: 'items', idempotencyScope: 'shashwatha' },
  { file: 'donation-transactions.json', type: 'DO', lineTable: 'donation_booking_items', lineCollection: 'items', idempotencyScope: 'donation' },
  { file: 'miscellaneous-receipts.json', type: 'MR', lineTable: 'miscellaneous_receipt_lines', lineCollection: 'items', idempotencyScope: 'miscellaneous' },
  { file: 'sales-transactions.json', type: 'SAL', lineTable: 'sales_transaction_items', lineCollection: 'items', idempotencyScope: 'sales' },
  { file: 'hall-bookings.json', type: 'HB', lineTable: 'hall_booking_lines', lineCollection: 'lines', idempotencyScope: 'hall' },
]

function fileArray(source: JsonMigrationSource, file: JsonMigrationFile): JsonRecord[] {
  return requiredArray(source.get(file), file)
}

function requiredBoolean(record: JsonRecord, key: string, file: string): boolean {
  const value = record[key]
  if (typeof value !== 'boolean') throw new Error(`${file} has an invalid ${key} field.`)
  return value
}

function optionalBoolean(record: JsonRecord, key: string, fallback = false): boolean {
  const value = record[key]
  if (value === undefined || value === null) return fallback
  if (typeof value !== 'boolean') throw new Error(`A migration record has an invalid ${key} field.`)
  return value
}

function optionalRecord(record: JsonRecord, key: string): JsonRecord | undefined {
  const value = record[key]
  if (value === undefined || value === null) return undefined
  if (!isRecord(value)) throw new Error(`A migration record has an invalid ${key} field.`)
  return value
}

function listOfStrings(record: JsonRecord, key: string, file: string): string[] {
  const value = record[key]
  if (!Array.isArray(value) || !value.every((entry) => typeof entry === 'string')) {
    throw new Error(`${file} has an invalid ${key} field.`)
  }
  return value
}

function sqlDateTime(value: string, field: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) throw new Error(`A migration record has an invalid ${field} date.`)
  return date.toISOString().replace('T', ' ').replace('Z', '')
}

function sqlDate(value: string, field: string): string {
  const datePart = value.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    throw new Error(`A migration record has an invalid ${field} date.`)
  }
  const date = new Date(`${datePart}T00:00:00.000Z`)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== datePart) {
    throw new Error(`A migration record has an invalid ${field} date.`)
  }
  return datePart
}

function financialYearStart(value: string): number {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) throw new Error('A receipt has an invalid creation date.')
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(date)
  const year = Number(parts.find((part) => part.type === 'year')?.value)
  const month = Number(parts.find((part) => part.type === 'month')?.value)
  if (!Number.isInteger(year) || !Number.isInteger(month)) {
    throw new Error('Unable to determine a receipt financial year.')
  }
  return month >= 4 ? year : year - 1
}

function amount(record: JsonRecord, key: string, file: string): string {
  return decimalRupees(asPaise(requiredNumber(record, key, file), key))
}

function optionalAmount(record: JsonRecord, key: string): string {
  return decimalRupees(asPaise(optionalNumber(record, key), key))
}

function encryptedColumns(value: string): ExecuteValues[] {
  const encrypted = encryptSensitiveField(value)
  return [encrypted.ciphertext, encrypted.nonce, encrypted.authTag, encrypted.keyVersion]
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest()
}

async function insert(
  connection: PoolConnection,
  sql: string,
  values: ExecuteValues[],
): Promise<void> {
  await connection.execute(sql, values)
}

async function insertReceiptHeader(
  connection: PoolConnection,
  record: JsonRecord,
  module: ReceiptModule,
  totalAmount: number,
): Promise<void> {
  const receiptId = requiredString(record, 'id', module.file)
  const receiptNumber = requiredString(record, 'receiptNumber', module.file)
  const createdAt = requiredString(record, 'createdAt', module.file)
  const cancelledAt = optionalString(record, 'cancelledAt')
  const cancelledBy = optionalString(record, 'cancelledByUserId')
  const status = record.status === 'CANCELLED' || cancelledAt ? 'CANCELLED' : 'ACTIVE'
  await insert(
    connection,
    `INSERT INTO financial_receipts
      (id, receipt_type, receipt_number, financial_year_start, created_at, created_by_user_id,
       total_amount, status, cancelled_at, cancelled_by_user_id, cancellation_reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      receiptId,
      module.type,
      receiptNumber,
      financialYearStart(createdAt),
      sqlDateTime(createdAt, 'createdAt'),
      optionalString(record, 'createdByUserId') ?? null,
      decimalRupees(asPaise(totalAmount, 'total')),
      status,
      cancelledAt ? sqlDateTime(cancelledAt, 'cancelledAt') : null,
      cancelledBy ?? null,
      optionalString(record, 'cancellationReason') ?? null,
    ],
  )

  const idempotencyKey = optionalString(record, 'idempotencyKey')
  if (idempotencyKey) {
    const fingerprint = optionalString(record, 'requestFingerprint')
    await insert(
      connection,
      `INSERT INTO idempotency_requests
        (operation_scope, key_hash, request_fingerprint, receipt_id, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [
        module.idempotencyScope,
        digest(idempotencyKey),
        fingerprint && /^[a-f0-9]{64}$/i.test(fingerprint) ? Buffer.from(fingerprint, 'hex') : digest(fingerprint ?? ''),
        receiptId,
        sqlDateTime(createdAt, 'createdAt'),
      ],
    )
  }

  if (status === 'CANCELLED' && cancelledAt && cancelledBy) {
    await insert(
      connection,
      `INSERT INTO receipt_cancellation_events
        (receipt_id, cancelled_by_user_id, cancelled_at, reason)
       VALUES (?, ?, ?, ?)`,
      [
        receiptId,
        cancelledBy,
        sqlDateTime(cancelledAt, 'cancelledAt'),
        optionalString(record, 'cancellationReason') ?? 'Cancelled from ERP report',
      ],
    )
  }
}

async function insertPayment(
  connection: PoolConnection,
  receiptId: string,
  payment: JsonRecord,
): Promise<void> {
  const bankId = optionalString(payment, 'bankId') || null
  const bankAccount = optionalString(payment, 'bankAccountNumber')
  const encrypted = bankAccount ? encryptedColumns(bankAccount) : [null, null, null, null]
  await insert(
    connection,
    `INSERT INTO receipt_payments
      (id, receipt_id, mode, bank_id, bank_name_snapshot,
       bank_account_ciphertext, bank_account_nonce, bank_account_auth_tag, bank_account_key_version,
       transaction_reference, cheque_number, cheque_date, total_amount, amount_received,
       balance_amount, payment_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      optionalString(payment, 'id') ?? randomUUID(),
      receiptId,
      requiredString(payment, 'mode', 'payment'),
      bankId,
      optionalString(payment, 'bankName') ?? null,
      ...encrypted,
      optionalString(payment, 'transactionReference') ?? null,
      optionalString(payment, 'chequeNumber') ?? null,
      optionalString(payment, 'chequeDate') ? sqlDate(optionalString(payment, 'chequeDate')!, 'chequeDate') : null,
      amount(payment, 'totalAmountRupees', 'payment'),
      amount(payment, 'amountReceivedRupees', 'payment'),
      amount(payment, 'balanceAmountRupees', 'payment'),
      requiredString(payment, 'status', 'payment'),
      sqlDateTime(requiredString(payment, 'createdAt', 'payment'), 'payment.createdAt'),
    ],
  )
}

async function insertSevedarSnapshot(
  connection: PoolConnection,
  table: 'nitya_seva_bookings' | 'shashwatha_seva_bookings' | 'donation_bookings' | 'miscellaneous_receipts',
  receiptId: string,
  record: JsonRecord,
): Promise<void> {
  const sevedar = optionalRecord(record, 'sevedar')
  if (!sevedar) throw new Error('A booking is missing its devotee snapshot.')
  const panColumns = encryptedColumns(requiredString(sevedar, 'panCardNumber', 'sevedar snapshot'))
  if (table === 'donation_bookings') {
    await insert(
      connection,
      `INSERT INTO ${table}
        (receipt_id, sevedar_id, sevedar_first_name_snapshot, sevedar_last_name_snapshot,
         sevedar_mobile_snapshot, sevedar_address_snapshot, sevedar_pan_ciphertext,
         sevedar_pan_nonce, sevedar_pan_auth_tag, sevedar_pan_key_version,
         sevedar_family_code_snapshot, donation_in, remarks)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        receiptId,
        requiredString(record, 'sevedarId', 'donation-transactions.json'),
        requiredString(sevedar, 'firstName', 'sevedar snapshot'),
        requiredString(sevedar, 'lastName', 'sevedar snapshot'),
        requiredString(sevedar, 'primaryMobile', 'sevedar snapshot'),
        requiredString(sevedar, 'address', 'sevedar snapshot'),
        ...panColumns,
        requiredString(sevedar, 'familyCode', 'sevedar snapshot'),
        optionalString(record, 'donationIn') ?? null,
        optionalString(record, 'remarks') ?? null,
      ],
    )
  } else if (table === 'miscellaneous_receipts') {
    await insert(
      connection,
      `INSERT INTO ${table}
        (receipt_id, sevedar_id, sevedar_first_name_snapshot, sevedar_last_name_snapshot,
         sevedar_mobile_snapshot, sevedar_address_snapshot, sevedar_pan_ciphertext,
         sevedar_pan_nonce, sevedar_pan_auth_tag, sevedar_pan_key_version,
         sevedar_family_code_snapshot, remarks)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        receiptId,
        requiredString(record, 'sevedarId', 'miscellaneous-receipts.json'),
        requiredString(sevedar, 'firstName', 'sevedar snapshot'),
        requiredString(sevedar, 'lastName', 'sevedar snapshot'),
        requiredString(sevedar, 'primaryMobile', 'sevedar snapshot'),
        requiredString(sevedar, 'address', 'sevedar snapshot'),
        ...panColumns,
        requiredString(sevedar, 'familyCode', 'sevedar snapshot'),
        optionalString(record, 'remarks') ?? '',
      ],
    )
  } else {
    await insert(
      connection,
      `INSERT INTO ${table}
        (receipt_id, sevedar_id, sevedar_first_name_snapshot, sevedar_last_name_snapshot,
         sevedar_mobile_snapshot, sevedar_address_snapshot, sevedar_pan_ciphertext,
         sevedar_pan_nonce, sevedar_pan_auth_tag, sevedar_pan_key_version,
         sevedar_family_code_snapshot, seva_in_name_of, remarks, send_prasad)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        receiptId,
        requiredString(record, 'sevedarId', `${table}.json`),
        requiredString(sevedar, 'firstName', 'sevedar snapshot'),
        requiredString(sevedar, 'lastName', 'sevedar snapshot'),
        requiredString(sevedar, 'primaryMobile', 'sevedar snapshot'),
        requiredString(sevedar, 'address', 'sevedar snapshot'),
        ...panColumns,
        requiredString(sevedar, 'familyCode', 'sevedar snapshot'),
        requiredString(record, 'sevaInNameOf', `${table}.json`),
        optionalString(record, 'remarks') ?? '',
        optionalBoolean(record, 'sendPrasad'),
      ],
    )
  }
}

async function insertMasterData(connection: PoolConnection, source: JsonMigrationSource): Promise<void> {
  for (const row of fileArray(source, 'users.json')) {
    await insert(connection,
      `INSERT INTO users (id, name, mobile, username, password_hash, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, TRUE, ?, ?)`,
      [
        requiredString(row, 'id', 'users.json'),
        requiredString(row, 'name', 'users.json'),
        requiredString(row, 'mobile', 'users.json'),
        requiredString(row, 'username', 'users.json'),
        requiredString(row, 'passwordHash', 'users.json'),
        sqlDateTime(requiredString(row, 'createdAt', 'users.json'), 'createdAt'),
        sqlDateTime(requiredString(row, 'updatedAt', 'users.json'), 'updatedAt'),
      ],
    )
  }

  for (const permission of fileArray(source, 'user-permissions.json')) {
    const userId = requiredString(permission, 'userId', 'user-permissions.json')
    await insert(connection,
      `INSERT INTO user_permissions (user_id, created_at, updated_at) VALUES (?, ?, ?)`,
      [
        userId,
        sqlDateTime(requiredString(permission, 'createdAt', 'user-permissions.json'), 'createdAt'),
        sqlDateTime(requiredString(permission, 'updatedAt', 'user-permissions.json'), 'updatedAt'),
      ],
    )
    for (const role of listOfStrings(permission, 'roles', 'user-permissions.json')) {
      await insert(connection, 'INSERT INTO user_permission_roles (user_id, role_key) VALUES (?, ?)', [userId, role])
    }
    for (const moduleKey of listOfStrings(permission, 'moduleKeys', 'user-permissions.json')) {
      await insert(connection, 'INSERT INTO user_permission_modules (user_id, module_key) VALUES (?, ?)', [userId, moduleKey])
    }
  }

  for (const row of fileArray(source, 'deities.json')) {
    await insert(connection, 'INSERT INTO deities (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [
      requiredString(row, 'id', 'deities.json'),
      requiredString(row, 'name', 'deities.json'),
      sqlDateTime(requiredString(row, 'createdAt', 'deities.json'), 'createdAt'),
      sqlDateTime(requiredString(row, 'updatedAt', 'deities.json'), 'updatedAt'),
    ])
  }
  for (const row of fileArray(source, 'nitya-sevas.json')) {
    await insert(connection,
      `INSERT INTO nitya_sevas
       (id, seva_number, deity_id, seva_name, amount, token_prefix, bhat_seva_payment,
        actual_expense, seva_to_god, minimum_amount, ledger_name, is_amount_editable,
        require_sevedar_details, disable_seva_date, is_capping, link_with_inventory, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        requiredString(row, 'id', 'nitya-sevas.json'),
        row.sevaNumber === null || row.sevaNumber === undefined ? null : requiredNumber(row, 'sevaNumber', 'nitya-sevas.json'),
        requiredString(row, 'deityId', 'nitya-sevas.json'),
        requiredString(row, 'sevaName', 'nitya-sevas.json'),
        amount(row, 'amount', 'nitya-sevas.json'),
        requiredString(row, 'tokenPrefix', 'nitya-sevas.json'),
        amount(row, 'bhatSevaPayment', 'nitya-sevas.json'),
        amount(row, 'actualExpense', 'nitya-sevas.json'),
        amount(row, 'sevaToGod', 'nitya-sevas.json'),
        amount(row, 'minimumAmount', 'nitya-sevas.json'),
        requiredString(row, 'ledgerName', 'nitya-sevas.json'),
        requiredBoolean(row, 'isAmountEditable', 'nitya-sevas.json'),
        requiredBoolean(row, 'requireSevedarDetails', 'nitya-sevas.json'),
        requiredBoolean(row, 'disableSevaDate', 'nitya-sevas.json'),
        requiredBoolean(row, 'isCapping', 'nitya-sevas.json'),
        requiredBoolean(row, 'linkWithInventory', 'nitya-sevas.json'),
        sqlDateTime(requiredString(row, 'createdAt', 'nitya-sevas.json'), 'createdAt'),
        sqlDateTime(requiredString(row, 'updatedAt', 'nitya-sevas.json'), 'updatedAt'),
      ],
    )
  }
  for (const row of fileArray(source, 'shashwatha-sevas.json')) {
    await insert(connection,
      `INSERT INTO shashwatha_sevas
       (id, deity_id, seva_name, amount, token_prefix, bhat_seva_payment, actual_expense,
        seva_to_god, minimum_amount, ledger_name, is_amount_editable, require_sevedar_details,
        disable_seva_date, is_capping, link_with_inventory, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        requiredString(row, 'id', 'shashwatha-sevas.json'),
        requiredString(row, 'deityId', 'shashwatha-sevas.json'),
        requiredString(row, 'sevaName', 'shashwatha-sevas.json'),
        amount(row, 'amount', 'shashwatha-sevas.json'),
        requiredString(row, 'tokenPrefix', 'shashwatha-sevas.json'),
        amount(row, 'bhatSevaPayment', 'shashwatha-sevas.json'),
        amount(row, 'actualExpense', 'shashwatha-sevas.json'),
        amount(row, 'sevaToGod', 'shashwatha-sevas.json'),
        amount(row, 'minimumAmount', 'shashwatha-sevas.json'),
        requiredString(row, 'ledgerName', 'shashwatha-sevas.json'),
        requiredBoolean(row, 'isAmountEditable', 'shashwatha-sevas.json'),
        requiredBoolean(row, 'requireSevedarDetails', 'shashwatha-sevas.json'),
        requiredBoolean(row, 'disableSevaDate', 'shashwatha-sevas.json'),
        requiredBoolean(row, 'isCapping', 'shashwatha-sevas.json'),
        requiredBoolean(row, 'linkWithInventory', 'shashwatha-sevas.json'),
        sqlDateTime(requiredString(row, 'createdAt', 'shashwatha-sevas.json'), 'createdAt'),
        sqlDateTime(requiredString(row, 'updatedAt', 'shashwatha-sevas.json'), 'updatedAt'),
      ],
    )
  }
  for (const row of fileArray(source, 'donation-types.json')) {
    await insert(connection,
      `INSERT INTO donation_types
       (id, donation_type, amount, is_corpus_fund, ledger_name, link_with_inventory,
        token_prefix, token_prefix_history, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        requiredString(row, 'id', 'donation-types.json'),
        requiredString(row, 'donationType', 'donation-types.json'),
        amount(row, 'amount', 'donation-types.json'),
        requiredBoolean(row, 'isCorpusFund', 'donation-types.json'),
        requiredString(row, 'ledgerName', 'donation-types.json'),
        requiredBoolean(row, 'linkWithInventory', 'donation-types.json'),
        optionalString(row, 'tokenPrefix') ?? null,
        JSON.stringify(Array.isArray(row.tokenPrefixHistory) ? row.tokenPrefixHistory : []),
        sqlDateTime(requiredString(row, 'createdAt', 'donation-types.json'), 'createdAt'),
        sqlDateTime(requiredString(row, 'updatedAt', 'donation-types.json'), 'updatedAt'),
      ],
    )
  }
  for (const row of fileArray(source, 'coupon-groups.json')) {
    await insert(connection, 'INSERT INTO coupon_groups (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [
      requiredString(row, 'id', 'coupon-groups.json'),
      requiredString(row, 'name', 'coupon-groups.json'),
      sqlDateTime(requiredString(row, 'createdAt', 'coupon-groups.json'), 'createdAt'),
      sqlDateTime(requiredString(row, 'updatedAt', 'coupon-groups.json'), 'updatedAt'),
    ])
  }
  const deities = new Map(fileArray(source, 'deities.json').map((row) => [
    requiredString(row, 'id', 'deities.json'),
    requiredString(row, 'name', 'deities.json'),
  ]))
  const couponGroups = new Map(fileArray(source, 'coupon-groups.json').map((row) => [
    requiredString(row, 'id', 'coupon-groups.json'),
    requiredString(row, 'name', 'coupon-groups.json'),
  ]))
  for (const row of fileArray(source, 'coupons.json')) {
    const groupId = optionalString(row, 'groupId')
    const deityId = optionalString(row, 'deityId')
    await insert(connection,
      `INSERT INTO coupons
       (id, serial_prefix, name_kn, group_id, group_name_snapshot, deity_id,
        deity_name_snapshot, function_key, bhat_seva_payment, rate, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        requiredString(row, 'id', 'coupons.json'),
        requiredString(row, 'serialPrefix', 'coupons.json'),
        requiredString(row, 'nameKn', 'coupons.json'),
        groupId ?? null,
        groupId ? couponGroups.get(groupId) ?? null : null,
        deityId ?? null,
        deityId ? deities.get(deityId) ?? null : null,
        optionalString(row, 'functionKey') ?? null,
        amount(row, 'bhatSevaPaymentRupees', 'coupons.json'),
        amount(row, 'rateRupees', 'coupons.json'),
        requiredBoolean(row, 'isActive', 'coupons.json'),
        sqlDateTime(requiredString(row, 'createdAt', 'coupons.json'), 'createdAt'),
        sqlDateTime(requiredString(row, 'updatedAt', 'coupons.json'), 'updatedAt'),
      ],
    )
  }

  for (const row of fileArray(source, 'banks.json')) {
    const account = encryptedColumns(requiredString(row, 'accountNumber', 'banks.json'))
    await insert(connection,
      `INSERT INTO banks
       (id, bank_name, branch, account_ciphertext, account_nonce, account_auth_tag,
        account_key_version, ifsc_code, is_active, is_default_coupon_bank, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        requiredString(row, 'id', 'banks.json'),
        requiredString(row, 'bankName', 'banks.json'),
        requiredString(row, 'branch', 'banks.json'),
        ...account,
        requiredString(row, 'ifscCode', 'banks.json'),
        requiredBoolean(row, 'isActive', 'banks.json'),
        optionalBoolean(row, 'isDefaultCouponBank'),
        sqlDateTime(requiredString(row, 'createdAt', 'banks.json'), 'createdAt'),
        sqlDateTime(requiredString(row, 'updatedAt', 'banks.json'), 'updatedAt'),
      ],
    )
  }
  for (const row of fileArray(source, 'sales-items.json')) {
    await insert(connection,
      'INSERT INTO sales_items (id, name, price, gst_percent, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        requiredString(row, 'id', 'sales-items.json'),
        requiredString(row, 'name', 'sales-items.json'),
        amount(row, 'priceRupees', 'sales-items.json'),
        decimalRupees(asPaise(requiredNumber(row, 'gstPercent', 'sales-items.json'), 'gstPercent')),
        requiredBoolean(row, 'isActive', 'sales-items.json'),
        sqlDateTime(requiredString(row, 'createdAt', 'sales-items.json'), 'createdAt'),
        sqlDateTime(requiredString(row, 'updatedAt', 'sales-items.json'), 'updatedAt'),
      ],
    )
  }
  for (const row of fileArray(source, 'miscellaneous-receipt-items.json')) {
    await insert(connection, 'INSERT INTO miscellaneous_receipt_item_master (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [
      requiredString(row, 'id', 'miscellaneous-receipt-items.json'),
      requiredString(row, 'name', 'miscellaneous-receipt-items.json'),
      sqlDateTime(requiredString(row, 'createdAt', 'miscellaneous-receipt-items.json'), 'createdAt'),
      sqlDateTime(requiredString(row, 'updatedAt', 'miscellaneous-receipt-items.json'), 'updatedAt'),
    ])
  }
  for (const row of fileArray(source, 'hall-floors.json')) {
    await insert(connection, 'INSERT INTO hall_floors (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [
      requiredString(row, 'id', 'hall-floors.json'),
      requiredString(row, 'name', 'hall-floors.json'),
      sqlDateTime(requiredString(row, 'createdAt', 'hall-floors.json'), 'createdAt'),
      sqlDateTime(requiredString(row, 'updatedAt', 'hall-floors.json'), 'updatedAt'),
    ])
  }
  for (const row of fileArray(source, 'hall-halls.json')) {
    await insert(connection, 'INSERT INTO halls (id, name, floor_id, floor_name_snapshot, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [
      requiredString(row, 'id', 'hall-halls.json'),
      requiredString(row, 'name', 'hall-halls.json'),
      requiredString(row, 'floorId', 'hall-halls.json'),
      requiredString(row, 'floorName', 'hall-halls.json'),
      sqlDateTime(requiredString(row, 'createdAt', 'hall-halls.json'), 'createdAt'),
      sqlDateTime(requiredString(row, 'updatedAt', 'hall-halls.json'), 'updatedAt'),
    ])
  }
  for (const row of fileArray(source, 'hall-charges.json')) {
    await insert(connection,
      'INSERT INTO hall_charges (id, hall_id, hall_name_snapshot, charge_name, amount, cgst_percent, sgst_percent, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        requiredString(row, 'id', 'hall-charges.json'),
        requiredString(row, 'hallId', 'hall-charges.json'),
        requiredString(row, 'hallName', 'hall-charges.json'),
        requiredString(row, 'chargeName', 'hall-charges.json'),
        amount(row, 'amountRupees', 'hall-charges.json'),
        decimalRupees(asPaise(optionalNumber(row, 'cgstPercent'), 'cgstPercent')),
        decimalRupees(asPaise(optionalNumber(row, 'sgstPercent'), 'sgstPercent')),
        sqlDateTime(requiredString(row, 'createdAt', 'hall-charges.json'), 'createdAt'),
        sqlDateTime(requiredString(row, 'updatedAt', 'hall-charges.json'), 'updatedAt'),
      ],
    )
  }

  for (const row of fileArray(source, 'sevedars.json')) {
    await insert(connection,
      `INSERT INTO sevedars
       (id, first_name, last_name, primary_mobile, address, pan_ciphertext, pan_nonce,
        pan_auth_tag, pan_key_version, family_code, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        requiredString(row, 'id', 'sevedars.json'),
        requiredString(row, 'firstName', 'sevedars.json'),
        requiredString(row, 'lastName', 'sevedars.json'),
        requiredString(row, 'primaryMobile', 'sevedars.json'),
        requiredString(row, 'address', 'sevedars.json'),
        ...encryptedColumns(requiredString(row, 'panCardNumber', 'sevedars.json')),
        requiredString(row, 'familyCode', 'sevedars.json'),
        sqlDateTime(requiredString(row, 'createdAt', 'sevedars.json'), 'createdAt'),
        sqlDateTime(requiredString(row, 'updatedAt', 'sevedars.json'), 'updatedAt'),
      ],
    )
  }
}

async function insertReceiptData(connection: PoolConnection, source: JsonMigrationSource): Promise<void> {
  for (const module of receiptModules) {
    for (const record of fileArray(source, module.file)) {
      const receiptId = requiredString(record, 'id', module.file)
      const total = requiredNumber(record, 'totalAmountRupees', module.file)
      await insertReceiptHeader(connection, record, module, total)

      switch (module.type) {
        case 'CP': {
          await insert(connection, 'INSERT INTO coupon_transactions (receipt_id, payment_method, bank_id) VALUES (?, ?, ?)', [
            receiptId,
            requiredString(record, 'paymentMethod', module.file),
            optionalString(record, 'bankId') ?? null,
          ])
          for (const item of requiredArray(record.items, module.file)) {
            await insert(connection,
              `INSERT INTO coupon_transaction_items
               (receipt_id, coupon_id, coupon_name_snapshot, group_name_snapshot, quantity, unit_price, line_total)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [
                receiptId,
                requiredString(item, 'couponId', module.file),
                requiredString(item, 'couponName', module.file),
                optionalString(item, 'groupName') ?? null,
                requiredNumber(item, 'quantity', module.file),
                amount(item, 'unitPriceRupees', module.file),
                amount(item, 'totalRupees', module.file),
              ],
            )
            const numbers = item.couponNumbers === undefined ? [] : listOfStrings(item, 'couponNumbers', module.file)
            for (const serialNumber of numbers) {
              const match = /^(C[1-9]\d*)-(\d+)$/.exec(serialNumber)
              if (!match) throw new Error(`${module.file} contains an invalid coupon serial format.`)
              await insert(connection,
                'INSERT INTO coupon_unit_serials (serial_number, coupon_prefix, sequence_number, coupon_id, receipt_id) VALUES (?, ?, ?, ?, ?)',
                [serialNumber, match[1], Number(match[2]), requiredString(item, 'couponId', module.file), receiptId],
              )
            }
          }
          break
        }
        case 'NS':
        case 'SHW': {
          const table = module.type === 'NS' ? 'nitya_seva_bookings' : 'shashwatha_seva_bookings'
          await insertSevedarSnapshot(connection, table, receiptId, record)
          const payment = optionalRecord(record, 'payment')
          if (!payment) throw new Error(`${module.file} has a booking without a payment record.`)
          await insertPayment(connection, receiptId, payment)
          for (const item of requiredArray(record.items, module.file)) {
            const isNitya = module.type === 'NS'
            const itemTable = isNitya ? 'nitya_seva_booking_items' : 'shashwatha_seva_booking_items'
            await insert(connection,
              `INSERT INTO ${itemTable}
               (id, receipt_id, ${isNitya ? 'nitya_seva_id' : 'shashwatha_seva_id'}, deity_id,
                deity_name_snapshot, seva_name_snapshot, token_prefix, ${isNitya ? 'token_number,' : ''}
                performance_date, quantity, unit_amount, line_total)
               VALUES (${new Array(isNitya ? 12 : 11).fill('?').join(', ')})`,
              [
                requiredString(item, 'id', module.file),
                receiptId,
                requiredString(item, isNitya ? 'nityaSevaId' : 'shashwathaSevaId', module.file),
                requiredString(item, 'deityId', module.file),
                requiredString(item, 'deityName', module.file),
                requiredString(item, 'sevaName', module.file),
                requiredString(item, 'tokenPrefix', module.file),
                ...(isNitya ? [item.tokenNumber === undefined ? null : requiredNumber(item, 'tokenNumber', module.file)] : []),
                sqlDate(requiredString(item, 'performanceDate', module.file), 'performanceDate'),
                requiredNumber(item, 'quantity', module.file),
                amount(item, 'unitAmountRupees', module.file),
                amount(item, 'totalAmountRupees', module.file),
              ],
            )
          }
          break
        }
        case 'DO': {
          await insertSevedarSnapshot(connection, 'donation_bookings', receiptId, record)
          const payment = optionalRecord(record, 'payment')
          if (!payment) throw new Error(`${module.file} has a booking without a payment record.`)
          await insertPayment(connection, receiptId, payment)
          for (const item of requiredArray(record.items, module.file)) {
            await insert(connection,
              `INSERT INTO donation_booking_items
               (id, receipt_id, donation_type_id, donation_type_snapshot, quantity, unit_amount,
                line_total, is_corpus_fund, ledger_name_snapshot, link_with_inventory)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                requiredString(item, 'id', module.file),
                receiptId,
                requiredString(item, 'donationTypeId', module.file),
                requiredString(item, 'donationType', module.file),
                requiredNumber(item, 'quantity', module.file),
                amount(item, 'unitAmountRupees', module.file),
                amount(item, 'totalAmountRupees', module.file),
                requiredBoolean(item, 'isCorpusFund', module.file),
                requiredString(item, 'ledgerName', module.file),
                requiredBoolean(item, 'linkWithInventory', module.file),
              ],
            )
          }
          break
        }
        case 'MR': {
          await insertSevedarSnapshot(connection, 'miscellaneous_receipts', receiptId, record)
          const payment = optionalRecord(record, 'payment')
          if (!payment) throw new Error(`${module.file} has a receipt without a payment record.`)
          await insertPayment(connection, receiptId, payment)
          for (const item of requiredArray(record.items, module.file)) {
            await insert(connection,
              'INSERT INTO miscellaneous_receipt_lines (id, receipt_id, item_id, item_name_snapshot, income_head_snapshot, amount) VALUES (?, ?, ?, ?, ?, ?)',
              [
                requiredString(item, 'id', module.file),
                receiptId,
                requiredString(item, 'itemId', module.file),
                requiredString(item, 'itemName', module.file),
                requiredString(item, 'incomeHead', module.file),
                amount(item, 'amountRupees', module.file),
              ],
            )
          }
          break
        }
        case 'SAL': {
          const bankAccount = optionalString(record, 'bankAccountNumber')
          const encryptedBankAccount = bankAccount ? encryptedColumns(bankAccount) : [null, null, null, null]
          await insert(
            connection,
            `INSERT INTO sales_transactions
             (receipt_id, payment_method, bank_id, bank_name_snapshot, bank_account_ciphertext,
              bank_account_nonce, bank_account_auth_tag, bank_account_key_version, taxable_amount, gst_amount)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              receiptId,
              requiredString(record, 'paymentMethod', module.file),
              optionalString(record, 'bankId') ?? null,
              optionalString(record, 'bankName') ?? null,
              ...encryptedBankAccount,
              amount(record, 'taxableAmountRupees', module.file),
              amount(record, 'gstAmountRupees', module.file),
            ],
          )
          for (const item of requiredArray(record.items, module.file)) {
            await insert(connection,
              `INSERT INTO sales_transaction_items
               (receipt_id, sales_item_id, item_name_snapshot, quantity, unit_price, gst_percent,
                taxable_amount, gst_amount, line_total)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                receiptId,
                requiredString(item, 'salesItemId', module.file),
                requiredString(item, 'itemName', module.file),
                requiredNumber(item, 'quantity', module.file),
                amount(item, 'unitPriceRupees', module.file),
                decimalRupees(asPaise(requiredNumber(item, 'gstPercent', module.file), 'gstPercent')),
                amount(item, 'taxableRupees', module.file),
                amount(item, 'gstRupees', module.file),
                amount(item, 'totalRupees', module.file),
              ],
            )
          }
          break
        }
        case 'HB': {
          await insert(connection,
            `INSERT INTO hall_bookings
             (receipt_id, booking_date, event_name, first_name, last_name, mobile_number, city,
              pincode, address, comments, rent_amount, cgst_amount, sgst_amount, amount_paid,
              balance_amount, payment_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              receiptId,
              sqlDate(requiredString(record, 'bookingDate', module.file), 'bookingDate'),
              requiredString(record, 'eventName', module.file),
              requiredString(record, 'firstName', module.file),
              requiredString(record, 'lastName', module.file),
              requiredString(record, 'mobileNumber', module.file),
              requiredString(record, 'city', module.file),
              requiredString(record, 'pincode', module.file),
              requiredString(record, 'address', module.file),
              optionalString(record, 'comments') ?? '',
              amount(record, 'rentAmountRupees', module.file),
              amount(record, 'cgstAmountRupees', module.file),
              amount(record, 'sgstAmountRupees', module.file),
              amount(record, 'amountPaidRupees', module.file),
              amount(record, 'balanceAmountRupees', module.file),
              requiredString(record, 'paymentStatus', module.file),
            ],
          )
          const payment = {
            id: randomUUID(),
            mode: requiredString(record, 'paymentMode', module.file),
            bankId: optionalString(record, 'bankId'),
            bankName: optionalString(record, 'bankName'),
            bankAccountNumber: optionalString(record, 'bankAccountNumber'),
            transactionReference: optionalString(record, 'transactionReference'),
            chequeNumber: optionalString(record, 'chequeNumber'),
            chequeDate: optionalString(record, 'chequeDate'),
            totalAmountRupees: total,
            amountReceivedRupees: requiredNumber(record, 'amountPaidRupees', module.file),
            balanceAmountRupees: requiredNumber(record, 'balanceAmountRupees', module.file),
            status: requiredString(record, 'paymentStatus', module.file),
            createdAt: requiredString(record, 'createdAt', module.file),
          }
          await insertPayment(connection, receiptId, payment)
          for (const line of requiredArray(record.lines, module.file)) {
            await insert(connection,
              `INSERT INTO hall_booking_lines
               (receipt_id, hall_id, hall_name_snapshot, floor_id, floor_name_snapshot,
                charge_id, charge_name_snapshot, base_amount, cgst_percent, cgst_amount,
                sgst_percent, sgst_amount, line_total)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                receiptId,
                requiredString(line, 'hallId', module.file),
                requiredString(line, 'hallName', module.file),
                requiredString(line, 'floorId', module.file),
                requiredString(line, 'floorName', module.file),
                requiredString(line, 'chargeId', module.file),
                requiredString(line, 'chargeName', module.file),
                amount(line, 'baseAmountRupees', module.file),
                decimalRupees(asPaise(requiredNumber(line, 'cgstPercent', module.file), 'cgstPercent')),
                amount(line, 'cgstAmountRupees', module.file),
                decimalRupees(asPaise(requiredNumber(line, 'sgstPercent', module.file), 'sgstPercent')),
                amount(line, 'sgstAmountRupees', module.file),
                amount(line, 'lineTotalRupees', module.file),
              ],
            )
            if (record.status !== 'CANCELLED' && !record.cancelledAt) {
              await insert(connection,
                'INSERT INTO hall_booking_slot_claims (hall_id, booking_date, receipt_id) VALUES (?, ?, ?)',
                [
                  requiredString(line, 'hallId', module.file),
                  sqlDate(requiredString(record, 'bookingDate', module.file), 'bookingDate'),
                  receiptId,
                ],
              )
            }
          }
          break
        }
      }
    }
  }
}

async function insertCounters(connection: PoolConnection, source: JsonMigrationSource): Promise<void> {
  const sequenceState = source.get('receipt-sequences.json')
  if (!isRecord(sequenceState) || !isRecord(sequenceState.receiptCounters) || !isRecord(sequenceState.couponCounters)) {
    throw new Error('receipt-sequences.json has an invalid format.')
  }

  const receiptMax = new Map<string, number>()
  for (const [key, value] of Object.entries(sequenceState.receiptCounters)) {
    const match = /^([A-Z]+):(\d{4})$/.exec(key)
    if (!match || typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
      throw new Error('receipt-sequences.json contains an invalid receipt counter.')
    }
    receiptMax.set(`${match[1]}:${match[2]}`, value)
  }
  for (const module of receiptModules) {
    for (const record of fileArray(source, module.file)) {
      const year = financialYearStart(requiredString(record, 'createdAt', module.file))
      const receiptNumber = requiredString(record, 'receiptNumber', module.file)
      const sequence = Number(/-(\d+)$/.exec(receiptNumber)?.[1])
      if (!Number.isSafeInteger(sequence) || sequence <= 0) {
        throw new Error(`${module.file} contains an invalid receipt number.`)
      }
      const key = `${module.type}:${year}`
      receiptMax.set(key, Math.max(receiptMax.get(key) ?? 0, sequence))
    }
  }
  for (const [key, currentNumber] of receiptMax) {
    const [series, year] = key.split(':')
    await insert(connection,
      `INSERT INTO receipt_sequences (series, financial_year_start, current_number)
       VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE current_number = GREATEST(current_number, VALUES(current_number))`,
      [series, Number(year), currentNumber],
    )
  }

  const couponMax = new Map<string, number>()
  for (const [prefix, value] of Object.entries(sequenceState.couponCounters)) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
      throw new Error('receipt-sequences.json contains an invalid coupon counter.')
    }
    couponMax.set(prefix, value)
  }
  for (const record of fileArray(source, 'coupon-transactions.json')) {
    for (const item of requiredArray(record.items, 'coupon-transactions.json')) {
      const serials = item.couponNumbers === undefined ? [] : listOfStrings(item, 'couponNumbers', 'coupon-transactions.json')
      for (const serial of serials) {
        const match = /^(C[1-9]\d*)-(\d+)$/.exec(serial)
        if (!match) throw new Error('coupon-transactions.json contains an invalid coupon serial.')
        couponMax.set(match[1], Math.max(couponMax.get(match[1]) ?? 0, Number(match[2])))
      }
    }
  }
  for (const [couponPrefix, currentNumber] of couponMax) {
    await insert(connection,
      `INSERT INTO coupon_sequences (coupon_prefix, current_number)
       VALUES (?, ?) ON DUPLICATE KEY UPDATE current_number = GREATEST(current_number, VALUES(current_number))`,
      [couponPrefix, currentNumber],
    )
  }

  const tokenCounters = source.get('nitya-seva-token-counters.json')
  if (!isRecord(tokenCounters)) throw new Error('nitya-seva-token-counters.json has an invalid format.')
  for (const [nityaSevaId, nextNumber] of Object.entries(tokenCounters)) {
    if (typeof nextNumber !== 'number' || !Number.isSafeInteger(nextNumber) || nextNumber < 1) {
      throw new Error('nitya-seva-token-counters.json contains an invalid token counter.')
    }
    await insert(connection,
      `INSERT INTO nitya_seva_token_sequences (nitya_seva_id, next_number, updated_at)
       VALUES (?, ?, UTC_TIMESTAMP(3))`,
      [nityaSevaId, nextNumber],
    )
  }
}

async function assertDatabaseEmpty(): Promise<void> {
  const pool = getMysqlPool()
  const [rows] = await pool.execute<CountRow[]>('SELECT COUNT(*) AS record_count FROM financial_receipts')
  const receiptCount = Number(rows[0]?.record_count ?? 0)
  const [users] = await pool.execute<CountRow[]>('SELECT COUNT(*) AS record_count FROM users')
  if (receiptCount !== 0 || Number(users[0]?.record_count ?? 0) !== 0) {
    throw new Error('JSON import requires an empty test database; existing records were not changed.')
  }
}

async function verifyImportedData(connection: PoolConnection, source: JsonMigrationSource): Promise<void> {
  const expected = summarizeSource(source)
  const [aggregateRows] = await connection.execute<ReceiptAggregateRow[]>(
    `SELECT receipt_type, COUNT(*) AS record_count,
       COALESCE(ROUND(SUM(total_amount) * 100), 0) AS total_paise
     FROM financial_receipts GROUP BY receipt_type`,
  )
  const aggregateByType = new Map(aggregateRows.map((row) => [
    row.receipt_type,
    { count: Number(row.record_count), totalPaise: Number(row.total_paise) },
  ]))
  const sourceNameByType = new Map(receiptModules.map((module) => [module.type, module.file]))
  const expectedTotals: Record<string, number> = {
    'coupon-transactions.json': expected.totalsPaise.couponTransactions,
    'nitya-seva-bookings.json': expected.totalsPaise.nityaSevaBookings,
    'shashwatha-seva-bookings.json': expected.totalsPaise.shashwathaSevaBookings,
    'donation-transactions.json': expected.totalsPaise.donationBookings,
    'miscellaneous-receipts.json': expected.totalsPaise.miscellaneousReceipts,
    'sales-transactions.json': expected.totalsPaise.salesTransactions,
    'hall-bookings.json': expected.totalsPaise.hallBookings,
  }
  for (const module of receiptModules) {
    const actual = aggregateByType.get(module.type) ?? { count: 0, totalPaise: 0 }
    const expectedCount = fileArray(source, module.file).length
    const expectedTotal = expectedTotals[module.file]
    if (actual.count !== expectedCount || actual.totalPaise !== expectedTotal) {
      throw new Error(`Post-import reconciliation failed for ${module.file}.`)
    }
  }

  const tableChecks: Array<[string, JsonMigrationFile, string]> = [
    ['users', 'users.json', 'SELECT COUNT(*) AS record_count FROM users'],
    ['user_permissions', 'user-permissions.json', 'SELECT COUNT(*) AS record_count FROM user_permissions'],
    ['deities', 'deities.json', 'SELECT COUNT(*) AS record_count FROM deities'],
    ['nitya_sevas', 'nitya-sevas.json', 'SELECT COUNT(*) AS record_count FROM nitya_sevas'],
    ['shashwatha_sevas', 'shashwatha-sevas.json', 'SELECT COUNT(*) AS record_count FROM shashwatha_sevas'],
    ['donation_types', 'donation-types.json', 'SELECT COUNT(*) AS record_count FROM donation_types'],
    ['coupon_groups', 'coupon-groups.json', 'SELECT COUNT(*) AS record_count FROM coupon_groups'],
    ['coupons', 'coupons.json', 'SELECT COUNT(*) AS record_count FROM coupons'],
    ['banks', 'banks.json', 'SELECT COUNT(*) AS record_count FROM banks'],
    ['sales_items', 'sales-items.json', 'SELECT COUNT(*) AS record_count FROM sales_items'],
    ['miscellaneous_receipt_item_master', 'miscellaneous-receipt-items.json', 'SELECT COUNT(*) AS record_count FROM miscellaneous_receipt_item_master'],
    ['hall_floors', 'hall-floors.json', 'SELECT COUNT(*) AS record_count FROM hall_floors'],
    ['halls', 'hall-halls.json', 'SELECT COUNT(*) AS record_count FROM halls'],
    ['hall_charges', 'hall-charges.json', 'SELECT COUNT(*) AS record_count FROM hall_charges'],
    ['sevedars', 'sevedars.json', 'SELECT COUNT(*) AS record_count FROM sevedars'],
  ]
  const countOfItems = (file: JsonMigrationFile, key: string): number =>
    fileArray(source, file).reduce((total, record) => total + requiredArray(record[key], file).length, 0)
  const countOfCouponNumbers = fileArray(source, 'coupon-transactions.json').reduce(
    (total, receipt) => total + requiredArray(receipt.items, 'coupon-transactions.json').reduce(
      (itemTotal, item) => itemTotal + (item.couponNumbers === undefined ? 0 : listOfStrings(item, 'couponNumbers', 'coupon-transactions.json').length),
      0,
    ),
    0,
  )
  const bookingTables: Array<[string, string, number]> = [
    ['coupon_transaction_items', 'SELECT COUNT(*) AS record_count FROM coupon_transaction_items', countOfItems('coupon-transactions.json', 'items')],
    ['coupon_unit_serials', 'SELECT COUNT(*) AS record_count FROM coupon_unit_serials', countOfCouponNumbers],
    ['nitya_seva_bookings', 'SELECT COUNT(*) AS record_count FROM nitya_seva_bookings', fileArray(source, 'nitya-seva-bookings.json').length],
    ['nitya_seva_booking_items', 'SELECT COUNT(*) AS record_count FROM nitya_seva_booking_items', countOfItems('nitya-seva-bookings.json', 'items')],
    ['shashwatha_seva_bookings', 'SELECT COUNT(*) AS record_count FROM shashwatha_seva_bookings', fileArray(source, 'shashwatha-seva-bookings.json').length],
    ['shashwatha_seva_booking_items', 'SELECT COUNT(*) AS record_count FROM shashwatha_seva_booking_items', countOfItems('shashwatha-seva-bookings.json', 'items')],
    ['donation_bookings', 'SELECT COUNT(*) AS record_count FROM donation_bookings', fileArray(source, 'donation-transactions.json').length],
    ['donation_booking_items', 'SELECT COUNT(*) AS record_count FROM donation_booking_items', countOfItems('donation-transactions.json', 'items')],
    ['miscellaneous_receipts', 'SELECT COUNT(*) AS record_count FROM miscellaneous_receipts', fileArray(source, 'miscellaneous-receipts.json').length],
    ['miscellaneous_receipt_lines', 'SELECT COUNT(*) AS record_count FROM miscellaneous_receipt_lines', countOfItems('miscellaneous-receipts.json', 'items')],
    ['sales_transactions', 'SELECT COUNT(*) AS record_count FROM sales_transactions', fileArray(source, 'sales-transactions.json').length],
    ['sales_transaction_items', 'SELECT COUNT(*) AS record_count FROM sales_transaction_items', countOfItems('sales-transactions.json', 'items')],
    ['hall_bookings', 'SELECT COUNT(*) AS record_count FROM hall_bookings', fileArray(source, 'hall-bookings.json').length],
    ['hall_booking_lines', 'SELECT COUNT(*) AS record_count FROM hall_booking_lines', countOfItems('hall-bookings.json', 'lines')],
  ]
  for (const [label, file, sql] of tableChecks) {
    const [rows] = await connection.execute<CountRow[]>(sql)
    if (Number(rows[0]?.record_count ?? 0) !== fileArray(source, file).length) {
      throw new Error(`Post-import record-count reconciliation failed for ${label}.`)
    }
  }
  for (const [label, sql, expectedCount] of bookingTables) {
    const [rows] = await connection.execute<CountRow[]>(sql)
    if (Number(rows[0]?.record_count ?? 0) !== expectedCount) {
      throw new Error(`Post-import record-count reconciliation failed for ${label}.`)
    }
  }
  const expectedPayments = ['nitya-seva-bookings.json', 'shashwatha-seva-bookings.json', 'donation-transactions.json', 'miscellaneous-receipts.json', 'hall-bookings.json']
    .reduce((sum, file) => sum + fileArray(source, file as JsonMigrationFile).length, 0)
  const [payments] = await connection.execute<CountRow[]>('SELECT COUNT(*) AS record_count FROM receipt_payments')
  if (Number(payments[0]?.record_count ?? 0) !== expectedPayments) {
    throw new Error('Post-import record-count reconciliation failed for receipt_payments.')
  }
  console.info(`Reconciled ${sourceNameByType.size} receipt types and ${tableChecks.length + bookingTables.length + 1} relational table counts with the copied JSON.`)
}

async function run(): Promise<void> {
  const host = process.env.DB_HOST?.trim().toLowerCase()
  const database = process.env.DB_NAME?.trim().toLowerCase()
  if (!['127.0.0.1', 'localhost', '::1'].includes(host ?? '') || !database?.includes('test')) {
    throw new Error('JSON import is restricted to a local database whose name includes "test".')
  }
  const sourceDirectory = await resolveJsonMigrationSource(process.argv[2] === '--source-dir' ? process.argv[3] : undefined)
  const source: JsonMigrationSource = new Map()
  for (const name of jsonFiles) {
    source.set(name, JSON.parse(await readFile(resolve(sourceDirectory, name), 'utf8')))
  }
  const summary = summarizeSource(source)
  const encryptionProbe = encryptSensitiveField('migration-key-check')
  if (decryptSensitiveField(encryptionProbe) !== 'migration-key-check') {
    throw new Error('The configured field-encryption key failed its verification check.')
  }
  await assertDatabaseEmpty()
  await withMysqlTransaction(async (connection) => {
    await insertMasterData(connection, source)
    await insertReceiptData(connection, source)
    await insertCounters(connection, source)
    await verifyImportedData(connection, source)
  })
  console.info(`Imported ${summary.files} copied JSON files; rupee totals reconciled in paise.`)
}

run()
  .catch((error: unknown) => {
    const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
      ? ` (${error.code})`
      : ''
    console.error(`JSON import failed${code}. No source values were logged.`)
    if (error instanceof Error && !('code' in error)) console.error(error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await closeMysqlPool()
  })
