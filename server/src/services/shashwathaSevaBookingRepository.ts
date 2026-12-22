import { createHash, randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { Pool, PoolConnection } from 'mysql2/promise'
import type {
  NewShashwathaSevaBooking,
  ShashwathaSevaBooking,
  ShashwathaSevaBookingItem,
  ShashwathaSevaPaymentStatus,
  StoredShashwathaSevaBooking,
} from '../models/shashwathaSevaBooking.js'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'
import { decryptSensitiveField, encryptSensitiveField } from '../utils/sensitiveData.js'
import { ShashwathaSevaBookingValidationError } from '../validators/shashwathaSevaBookingValidator.js'
import { financialYearStartYear, issueMysqlReceiptNumber } from './mysqlSequences.js'
import { ShashwathaSevaNotFoundError } from './shashwathaSevaRepository.js'
import { SevedarNotFoundError } from './sevedarRepository.js'

type ShashwathaBookingRow = RowDataPacket & {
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
  seva_in_name_of: string
  remarks: string
  send_prasad: number | boolean
  payment_id: string | null
  payment_mode: string | null
  bank_id: string | null
  bank_name_snapshot: string | null
  bank_account_ciphertext: Buffer | null
  bank_account_nonce: Buffer | null
  bank_account_auth_tag: Buffer | null
  bank_account_key_version: string | null
  payment_total: string | number | null
  amount_received: string | number | null
  balance_amount: string | number | null
  payment_status: string | null
  payment_created_at: Date | string | null
  item_id: string
  shashwatha_seva_id: string
  deity_id: string
  deity_name_snapshot: string
  seva_name_snapshot: string
  token_prefix: string
  performance_date: Date | string
  quantity: number
  unit_amount: string | number
  line_total: string | number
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
type ShashwathaMasterRow = RowDataPacket & {
  id: string
  deity_id: string
  deity_name: string
  seva_name: string
  amount: string | number
  token_prefix: string
  minimum_amount: string | number
  is_amount_editable: number | boolean
  disable_seva_date: number | boolean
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

export class ShashwathaSevaBookingConflictError extends Error {
  constructor() {
    super('This booking request key was already used for different booking details.')
    this.name = 'ShashwathaSevaBookingConflictError'
  }
}

export class ShashwathaSevaBookingNotFoundError extends Error {
  constructor() {
    super('Shashwatha Seva booking not found.')
    this.name = 'ShashwathaSevaBookingNotFoundError'
  }
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

function asIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid Shashwatha Seva receipt date.')
  return date.toISOString()
}

function dateOnly(value: Date | string): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return value.slice(0, 10)
}

function requestFingerprint(input: NewShashwathaSevaBooking): string {
  const canonicalInput = {
    sevedarId: input.sevedarId,
    sevaInNameOf: input.sevaInNameOf,
    remarks: input.remarks,
    sendPrasad: input.sendPrasad,
    paymentMode: input.paymentMode,
    ...(input.bankId ? { bankId: input.bankId } : {}),
    amountReceivedRupees: input.amountReceivedRupees,
    items: input.items,
  }
  return createHash('sha256').update(JSON.stringify(canonicalInput)).digest('hex')
}

function statusFromBalance(balancePaise: number, amountReceivedPaise: number): ShashwathaSevaPaymentStatus {
  if (balancePaise === 0) return 'PAID'
  return amountReceivedPaise > 0 ? 'PARTIAL' : 'UNPAID'
}

function shashwathaRowsToStored(rows: ShashwathaBookingRow[]): StoredShashwathaSevaBooking[] {
  const grouped = new Map<string, StoredShashwathaSevaBooking>()
  for (const row of rows) {
    let booking = grouped.get(row.receipt_id)
    if (!booking) {
      if (!row.payment_id || !row.payment_mode || row.payment_total === null ||
          row.amount_received === null || row.balance_amount === null ||
          !row.payment_status || !row.payment_created_at) {
        throw new Error('A Shashwatha Seva receipt is missing its payment record.')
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
      booking = {
        id: row.receipt_id,
        ...(row.created_by_user_id ? { createdByUserId: row.created_by_user_id } : {}),
        status: row.receipt_status,
        ...(row.cancelled_at ? { cancelledAt: asIsoString(row.cancelled_at) } : {}),
        ...(row.cancelled_by_user_id ? { cancelledByUserId: row.cancelled_by_user_id } : {}),
        ...(row.cancellation_reason ? { cancellationReason: row.cancellation_reason } : {}),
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
        sevaInNameOf: row.seva_in_name_of,
        remarks: row.remarks,
        sendPrasad: Boolean(row.send_prasad),
        items: [],
        totalAmountRupees: Number(row.total_amount),
        payment: {
          id: row.payment_id,
          mode: row.payment_mode as StoredShashwathaSevaBooking['payment']['mode'],
          ...(row.bank_id ? { bankId: row.bank_id } : {}),
          ...(row.bank_name_snapshot ? { bankName: row.bank_name_snapshot } : {}),
          ...(bankAccountNumber ? { bankAccountNumber } : {}),
          totalAmountRupees: Number(row.payment_total),
          amountReceivedRupees: Number(row.amount_received),
          balanceAmountRupees: Number(row.balance_amount),
          status: row.payment_status as ShashwathaSevaPaymentStatus,
          createdAt: asIsoString(row.payment_created_at),
        },
        idempotencyKey: '',
        requestFingerprint: '',
      }
      grouped.set(row.receipt_id, booking)
    }
    if (!booking) throw new Error('The database returned an item without its Shashwatha Seva booking.')
    booking.items.push({
      id: row.item_id,
      shashwathaSevaId: row.shashwatha_seva_id,
      deityId: row.deity_id,
      deityName: row.deity_name_snapshot,
      sevaName: row.seva_name_snapshot,
      tokenPrefix: row.token_prefix,
      performanceDate: dateOnly(row.performance_date),
      quantity: Number(row.quantity),
      unitAmountRupees: Number(row.unit_amount),
      totalAmountRupees: Number(row.line_total),
    })
  }
  return [...grouped.values()]
}

export async function readShashwathaSevaBookings(
  executor: Pool | PoolConnection = getMysqlPool(),
  receiptId?: string,
): Promise<StoredShashwathaSevaBooking[]> {
  const where = receiptId ? 'WHERE r.receipt_type = ? AND r.id = ?' : 'WHERE r.receipt_type = ?'
  const values = receiptId ? ['SHW', receiptId] : ['SHW']
  const [rows] = await executor.execute<ShashwathaBookingRow[]>(
    `SELECT r.id AS receipt_id, r.created_by_user_id, r.cancelled_at, r.cancelled_by_user_id,
       r.cancellation_reason, r.receipt_number, r.created_at, r.status AS receipt_status,
       r.total_amount, b.sevedar_id, b.sevedar_first_name_snapshot, b.sevedar_last_name_snapshot,
       b.sevedar_mobile_snapshot, b.sevedar_address_snapshot, b.sevedar_pan_ciphertext,
       b.sevedar_pan_nonce, b.sevedar_pan_auth_tag, b.sevedar_pan_key_version,
       b.sevedar_family_code_snapshot, b.seva_in_name_of, b.remarks, b.send_prasad,
       p.id AS payment_id, p.mode AS payment_mode, p.bank_id, p.bank_name_snapshot,
       p.bank_account_ciphertext, p.bank_account_nonce, p.bank_account_auth_tag,
       p.bank_account_key_version, p.total_amount AS payment_total, p.amount_received,
       p.balance_amount, p.payment_status, p.created_at AS payment_created_at,
       i.id AS item_id, i.shashwatha_seva_id, i.deity_id, i.deity_name_snapshot,
       i.seva_name_snapshot, i.token_prefix, i.performance_date, i.quantity,
       i.unit_amount, i.line_total
     FROM financial_receipts r
     JOIN shashwatha_seva_bookings b ON b.receipt_id = r.id
     JOIN shashwatha_seva_booking_items i ON i.receipt_id = r.id
     LEFT JOIN receipt_payments p ON p.receipt_id = r.id
     ${where}
     ORDER BY r.created_at DESC, r.id, i.id`,
    values,
  )
  return shashwathaRowsToStored(rows)
}

export function toPublicShashwathaSevaBooking(
  booking: StoredShashwathaSevaBooking,
): ShashwathaSevaBooking {
  const { idempotencyKey: _key, requestFingerprint: _fingerprint, ...publicBooking } = booking
  return publicBooking
}

export async function listShashwathaSevaBookingsForSevedar(sevedarId: string): Promise<ShashwathaSevaBooking[]> {
  return (await readShashwathaSevaBookings())
    .filter((booking) => booking.sevedarId === sevedarId)
    .map(toPublicShashwathaSevaBooking)
}

export async function listShashwathaSevaBookings(): Promise<ShashwathaSevaBooking[]> {
  return (await readShashwathaSevaBookings()).map(toPublicShashwathaSevaBooking)
}

export async function getShashwathaSevaBookingById(
  bookingId: string,
): Promise<ShashwathaSevaBooking | undefined> {
  const booking = (await readShashwathaSevaBookings(getMysqlPool(), bookingId))[0]
  return booking ? toPublicShashwathaSevaBooking(booking) : undefined
}

export function createShashwathaSevaBooking(
  input: NewShashwathaSevaBooking,
  createdByUserId?: string,
): Promise<{ booking: ShashwathaSevaBooking; created: boolean }> {
  const fingerprint = requestFingerprint(input)
  const keyHash = createHash('sha256').update(input.idempotencyKey, 'utf8').digest()
  return withMysqlTransaction(async (connection) => {
    const [existingRows] = await connection.execute<IdempotencyRow[]>(
      `SELECT receipt_id, request_fingerprint FROM idempotency_requests
       WHERE operation_scope = 'shashwatha' AND key_hash = ? FOR UPDATE`,
      [keyHash],
    )
    const existing = existingRows[0]
    if (existing) {
      if (!existing.request_fingerprint.equals(Buffer.from(fingerprint, 'hex'))) {
        throw new ShashwathaSevaBookingConflictError()
      }
      const booking = (await readShashwathaSevaBookings(connection, existing.receipt_id))[0]
      if (!booking) throw new Error('The idempotency record references a missing Shashwatha Seva booking.')
      return { booking: toPublicShashwathaSevaBooking(booking), created: false }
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
    const ids = input.items.map((item) => item.shashwathaSevaId)
    const [masterRows] = await connection.execute<ShashwathaMasterRow[]>(
      `SELECT s.id, s.deity_id, d.name AS deity_name, s.seva_name, s.amount, s.token_prefix,
         s.minimum_amount, s.is_amount_editable, s.disable_seva_date
       FROM shashwatha_sevas s JOIN deities d ON d.id = s.deity_id
       WHERE s.id IN (${ids.map(() => '?').join(', ')}) FOR UPDATE`,
      ids,
    )
    const masters = new Map(masterRows.map((master) => [master.id, master]))
    const now = new Date()
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now)
    const datePart = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((part) => part.type === type)?.value ?? ''
    const createdDate = `${datePart('year')}-${datePart('month')}-${datePart('day')}`
    let totalPaise = 0
    const items: ShashwathaSevaBookingItem[] = input.items.map((inputItem) => {
      const master = masters.get(inputItem.shashwathaSevaId)
      if (!master) throw new ShashwathaSevaNotFoundError()
      const unitAmount = inputItem.customAmountRupees ?? Number(master.amount)
      if (!master.is_amount_editable && inputItem.customAmountRupees !== undefined) {
        throw new ShashwathaSevaBookingValidationError(`${master.seva_name} has a fixed amount.`)
      }
      if (unitAmount < Number(master.minimum_amount)) {
        throw new ShashwathaSevaBookingValidationError(`Amount for ${master.seva_name} cannot be below its minimum amount.`)
      }
      const unitPaise = Math.round(unitAmount * 100)
      const linePaise = unitPaise * inputItem.quantity
      if (!Number.isSafeInteger(unitPaise) || !Number.isSafeInteger(linePaise) ||
          !Number.isSafeInteger(totalPaise + linePaise) || totalPaise + linePaise > 99999999999999) {
        throw new ShashwathaSevaBookingValidationError('The booking total is too large to process.')
      }
      totalPaise += linePaise
      return {
        id: randomUUID(),
        shashwathaSevaId: master.id,
        deityId: master.deity_id,
        deityName: master.deity_name,
        sevaName: master.seva_name,
        tokenPrefix: master.token_prefix,
        performanceDate: master.disable_seva_date ? createdDate : inputItem.performanceDate,
        quantity: inputItem.quantity,
        unitAmountRupees: unitPaise / 100,
        totalAmountRupees: linePaise / 100,
      }
    })
    const receivedPaise = Math.round(input.amountReceivedRupees * 100)
    if (!Number.isSafeInteger(receivedPaise) || receivedPaise > totalPaise) {
      throw new ShashwathaSevaBookingValidationError('Cash Received cannot exceed the total payment.')
    }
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
        throw new ShashwathaSevaBookingValidationError('The selected bank is not available. Choose an active bank and try again.')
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
    const receiptNumber = await issueMysqlReceiptNumber(connection, 'SHW', now)
    const receiptId = randomUUID()
    const totalAmount = totalPaise / 100
    const receivedAmount = receivedPaise / 100
    const balanceAmount = (totalPaise - receivedPaise) / 100
    const paymentStatus = statusFromBalance(totalPaise - receivedPaise, receivedPaise)
    await connection.execute(
      `INSERT INTO financial_receipts
       (id, receipt_type, receipt_number, financial_year_start, created_at, created_by_user_id,
        total_amount, status) VALUES (?, 'SHW', ?, ?, ?, ?, ?, 'ACTIVE')`,
      [receiptId, receiptNumber, financialYearStartYear(now), now, createdByUserId ?? null, totalAmount.toFixed(2)],
    )
    await connection.execute(
      `INSERT INTO idempotency_requests
       (operation_scope, key_hash, request_fingerprint, receipt_id, created_at)
       VALUES ('shashwatha', ?, ?, ?, ?)`,
      [keyHash, Buffer.from(fingerprint, 'hex'), receiptId, now],
    )
    const encryptedPan = encryptSensitiveField(sevedar.panCardNumber)
    await connection.execute(
      `INSERT INTO shashwatha_seva_bookings
       (receipt_id, sevedar_id, sevedar_first_name_snapshot, sevedar_last_name_snapshot,
        sevedar_mobile_snapshot, sevedar_address_snapshot, sevedar_pan_ciphertext,
        sevedar_pan_nonce, sevedar_pan_auth_tag, sevedar_pan_key_version,
        sevedar_family_code_snapshot, seva_in_name_of, remarks, send_prasad)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        receiptId, sevedar.id, sevedar.firstName, sevedar.lastName, sevedar.primaryMobile,
        sevedar.address, encryptedPan.ciphertext, encryptedPan.nonce, encryptedPan.authTag,
        encryptedPan.keyVersion, sevedar.familyCode, input.sevaInNameOf, input.remarks, input.sendPrasad,
      ],
    )
    for (const item of items) {
      await connection.execute(
        `INSERT INTO shashwatha_seva_booking_items
         (id, receipt_id, shashwatha_seva_id, deity_id, deity_name_snapshot,
          seva_name_snapshot, token_prefix, performance_date, quantity, unit_amount, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.id, receiptId, item.shashwathaSevaId, item.deityId, item.deityName,
          item.sevaName, item.tokenPrefix, item.performanceDate, item.quantity,
          item.unitAmountRupees.toFixed(2), item.totalAmountRupees.toFixed(2),
        ],
      )
    }
    const encryptedBank = bankAccountNumber ? encryptSensitiveField(bankAccountNumber) : undefined
    const paymentId = randomUUID()
    await connection.execute(
      `INSERT INTO receipt_payments
       (id, receipt_id, mode, bank_id, bank_name_snapshot, bank_account_ciphertext,
        bank_account_nonce, bank_account_auth_tag, bank_account_key_version, total_amount,
        amount_received, balance_amount, payment_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        paymentId, receiptId, input.paymentMode, bankId, bankName,
        encryptedBank?.ciphertext ?? null, encryptedBank?.nonce ?? null,
        encryptedBank?.authTag ?? null, encryptedBank?.keyVersion ?? null,
        totalAmount.toFixed(2), receivedAmount.toFixed(2), balanceAmount.toFixed(2),
        paymentStatus, now,
      ],
    )
    const booking: StoredShashwathaSevaBooking = {
      id: receiptId,
      ...(createdByUserId ? { createdByUserId } : {}),
      status: 'ACTIVE',
      receiptNumber,
      createdAt: now.toISOString(),
      sevedarId: sevedar.id,
      sevedar: {
        firstName: sevedar.firstName,
        lastName: sevedar.lastName,
        primaryMobile: sevedar.primaryMobile,
        address: sevedar.address,
        panCardNumber: sevedar.panCardNumber,
        familyCode: sevedar.familyCode,
      },
      sevaInNameOf: input.sevaInNameOf,
      remarks: input.remarks,
      sendPrasad: input.sendPrasad,
      items,
      totalAmountRupees: totalAmount,
      payment: {
        id: paymentId,
        mode: input.paymentMode,
        ...(bankId ? { bankId } : {}),
        ...(bankName ? { bankName } : {}),
        ...(bankAccountNumber ? { bankAccountNumber } : {}),
        totalAmountRupees: totalAmount,
        amountReceivedRupees: receivedAmount,
        balanceAmountRupees: balanceAmount,
        status: paymentStatus,
        createdAt: now.toISOString(),
      },
      idempotencyKey: input.idempotencyKey,
      requestFingerprint: fingerprint,
    }
    return { booking: toPublicShashwathaSevaBooking(booking), created: true }
  }).catch(async (error: unknown) => {
    if (errorCode(error) !== 'ER_DUP_ENTRY') throw error
    const [rows] = await getMysqlPool().execute<IdempotencyRow[]>(
      `SELECT receipt_id, request_fingerprint FROM idempotency_requests
       WHERE operation_scope = 'shashwatha' AND key_hash = ?`,
      [keyHash],
    )
    const existing = rows[0]
    if (!existing) throw error
    if (!existing.request_fingerprint.equals(Buffer.from(fingerprint, 'hex'))) {
      throw new ShashwathaSevaBookingConflictError()
    }
    const booking = (await readShashwathaSevaBookings(getMysqlPool(), existing.receipt_id))[0]
    if (!booking) throw new Error('The idempotency record references a missing Shashwatha Seva booking.')
    return { booking: toPublicShashwathaSevaBooking(booking), created: false }
  })
}
