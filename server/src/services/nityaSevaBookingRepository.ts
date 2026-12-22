import { createHash, randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { Pool, PoolConnection } from 'mysql2/promise'
import type {
  NewNityaSevaBooking,
  NityaSevaBooking,
  NityaSevaBookingItem,
  NityaSevaBookingPaymentSummary,
  NityaSevaBookingReportFilters,
  NityaSevaPaymentStatus,
  StoredNityaSevaBooking,
} from '../models/nityaSevaBooking.js'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'
import { decryptSensitiveField, encryptSensitiveField } from '../utils/sensitiveData.js'
import { NityaSevaBookingValidationError } from '../validators/nityaSevaBookingValidator.js'
import { financialYearStartYear, issueMysqlReceiptNumber, reserveMysqlNityaSevaTokenNumbers } from './mysqlSequences.js'
import { DeityNotFoundError } from './deityRepository.js'
import { NityaSevaNotFoundError } from './nityaSevaRepository.js'
import { SevedarNotFoundError } from './sevedarRepository.js'

type NityaBookingRow = RowDataPacket & {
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
  nitya_seva_id: string
  deity_id: string
  deity_name_snapshot: string
  seva_name_snapshot: string
  token_prefix: string
  token_number: string | number | null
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
type NityaMasterRow = RowDataPacket & {
  id: string
  seva_number: number | null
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

export class NityaSevaBookingConflictError extends Error {
  constructor() {
    super('This booking request key was already used for different booking details.')
    this.name = 'NityaSevaBookingConflictError'
  }
}

export class NityaSevaBookingNotFoundError extends Error {
  constructor() {
    super('Nitya Seva booking not found.')
    this.name = 'NityaSevaBookingNotFoundError'
  }
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

function asIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid Nitya Seva receipt date.')
  return date.toISOString()
}

function dateOnly(value: Date | string): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return value.slice(0, 10)
}

function requestFingerprint(input: NewNityaSevaBooking): string {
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

function statusFromBalance(balancePaise: number, amountReceivedPaise: number): NityaSevaPaymentStatus {
  if (balancePaise === 0) return 'PAID'
  return amountReceivedPaise > 0 ? 'PARTIAL' : 'UNPAID'
}

function templeDateKey(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((datePart) => datePart.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function reportSearchText(booking: StoredNityaSevaBooking): string {
  const paymentModeLabels = {
    CASH: 'Cash',
    CHEQUE: 'Cheque',
    UPI: 'UPI',
    ONLINE: 'Online',
    POS: 'POS',
    ADVANCE_BOOKING: 'Advance Booking',
    PARTIAL_PAYMENT: 'Partial Payment',
  } as const
  const receiptDate = new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(booking.createdAt))
  return [
    booking.receiptNumber,
    `${booking.sevedar.firstName} ${booking.sevedar.lastName}`,
    paymentModeLabels[booking.payment.mode],
    booking.totalAmountRupees,
    booking.payment.amountReceivedRupees,
    receiptDate,
    ...booking.items.flatMap((item) => [item.deityName, item.sevaName, item.tokenPrefix]),
  ].join(' ').toLocaleLowerCase()
}

function nityaRowsToStored(rows: NityaBookingRow[]): StoredNityaSevaBooking[] {
  const grouped = new Map<string, StoredNityaSevaBooking>()
  for (const row of rows) {
    let booking = grouped.get(row.receipt_id)
    if (!booking) {
      if (!row.payment_id || !row.payment_mode || row.payment_total === null ||
          row.amount_received === null || row.balance_amount === null ||
          !row.payment_status || !row.payment_created_at) {
        throw new Error('A Nitya Seva receipt is missing its payment record.')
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
          mode: row.payment_mode as StoredNityaSevaBooking['payment']['mode'],
          ...(row.bank_id ? { bankId: row.bank_id } : {}),
          ...(row.bank_name_snapshot ? { bankName: row.bank_name_snapshot } : {}),
          ...(bankAccountNumber ? { bankAccountNumber } : {}),
          totalAmountRupees: Number(row.payment_total),
          amountReceivedRupees: Number(row.amount_received),
          balanceAmountRupees: Number(row.balance_amount),
          status: row.payment_status as NityaSevaPaymentStatus,
          createdAt: asIsoString(row.payment_created_at),
        },
        idempotencyKey: '',
        requestFingerprint: '',
      }
      grouped.set(row.receipt_id, booking)
    }
    if (!booking) throw new Error('The database returned an item without its Nitya Seva booking.')
    booking.items.push({
      id: row.item_id,
      nityaSevaId: row.nitya_seva_id,
      deityId: row.deity_id,
      deityName: row.deity_name_snapshot,
      sevaName: row.seva_name_snapshot,
      tokenPrefix: row.token_prefix,
      ...(row.token_number !== null ? { tokenNumber: Number(row.token_number) } : {}),
      performanceDate: dateOnly(row.performance_date),
      quantity: Number(row.quantity),
      unitAmountRupees: Number(row.unit_amount),
      totalAmountRupees: Number(row.line_total),
    })
  }
  return [...grouped.values()]
}

export async function readNityaSevaBookings(
  executor: Pool | PoolConnection = getMysqlPool(),
  receiptId?: string,
): Promise<StoredNityaSevaBooking[]> {
  const where = receiptId ? 'WHERE r.receipt_type = ? AND r.id = ?' : 'WHERE r.receipt_type = ?'
  const values = receiptId ? ['NS', receiptId] : ['NS']
  const [rows] = await executor.execute<NityaBookingRow[]>(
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
       i.id AS item_id, i.nitya_seva_id, i.deity_id, i.deity_name_snapshot,
       i.seva_name_snapshot, i.token_prefix, i.token_number, i.performance_date,
       i.quantity, i.unit_amount, i.line_total
     FROM financial_receipts r
     JOIN nitya_seva_bookings b ON b.receipt_id = r.id
     JOIN nitya_seva_booking_items i ON i.receipt_id = r.id
     LEFT JOIN receipt_payments p ON p.receipt_id = r.id
     ${where}
     ORDER BY r.created_at DESC, r.id, i.id`,
    values,
  )
  return nityaRowsToStored(rows)
}

export function toPublicNityaSevaBooking(booking: StoredNityaSevaBooking): NityaSevaBooking {
  const { idempotencyKey: _key, requestFingerprint: _fingerprint, ...publicBooking } = booking
  return publicBooking
}

export async function listNityaSevaBookingsForSevedar(sevedarId: string): Promise<NityaSevaBooking[]> {
  return (await readNityaSevaBookings())
    .filter((booking) => booking.sevedarId === sevedarId)
    .map(toPublicNityaSevaBooking)
}

export async function listNityaSevaBookings(): Promise<NityaSevaBooking[]> {
  return (await readNityaSevaBookings()).map(toPublicNityaSevaBooking)
}

export async function getNityaSevaBookingPaymentSummary(
  filters: NityaSevaBookingReportFilters,
): Promise<NityaSevaBookingPaymentSummary> {
  const bookings = await readNityaSevaBookings()
  const totalsPaise = { cash: 0, upi: 0, cheque: 0, other: 0 }
  const search = filters.search?.trim().toLocaleLowerCase() ?? ''
  for (const booking of bookings) {
    if (booking.status === 'CANCELLED') continue
    const date = templeDateKey(booking.createdAt)
    if (!date || date < filters.fromDate || date > filters.toDate) continue
    if (search && !reportSearchText(booking).includes(search)) continue
    if (!booking.items.some((item) =>
      (!filters.deityId || item.deityId === filters.deityId) &&
      (!filters.nityaSevaId || item.nityaSevaId === filters.nityaSevaId),
    )) continue
    const received = Math.round(booking.payment.amountReceivedRupees * 100)
    switch (booking.payment.mode) {
      case 'CASH': totalsPaise.cash += received; break
      case 'UPI': totalsPaise.upi += received; break
      case 'CHEQUE': totalsPaise.cheque += received; break
      default: totalsPaise.other += received
    }
  }
  return {
    cash: totalsPaise.cash / 100,
    upi: totalsPaise.upi / 100,
    cheque: totalsPaise.cheque / 100,
    other: totalsPaise.other / 100,
    total: (totalsPaise.cash + totalsPaise.upi + totalsPaise.cheque + totalsPaise.other) / 100,
  }
}

export async function getNityaSevaBookingById(bookingId: string): Promise<NityaSevaBooking | undefined> {
  const booking = (await readNityaSevaBookings(getMysqlPool(), bookingId))[0]
  return booking ? toPublicNityaSevaBooking(booking) : undefined
}

export function createNityaSevaBooking(
  input: NewNityaSevaBooking,
  createdByUserId?: string,
): Promise<{ booking: NityaSevaBooking; created: boolean }> {
  const fingerprint = requestFingerprint(input)
  const keyHash = createHash('sha256').update(input.idempotencyKey, 'utf8').digest()
  return withMysqlTransaction(async (connection) => {
    const [existingRows] = await connection.execute<IdempotencyRow[]>(
      `SELECT receipt_id, request_fingerprint FROM idempotency_requests
       WHERE operation_scope = 'nitya' AND key_hash = ? FOR UPDATE`,
      [keyHash],
    )
    const existing = existingRows[0]
    if (existing) {
      if (!existing.request_fingerprint.equals(Buffer.from(fingerprint, 'hex'))) {
        throw new NityaSevaBookingConflictError()
      }
      const booking = (await readNityaSevaBookings(connection, existing.receipt_id))[0]
      if (!booking) throw new Error('The idempotency record references a missing Nitya Seva booking.')
      return { booking: toPublicNityaSevaBooking(booking), created: false }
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
    const ids = input.items.map((item) => item.nityaSevaId)
    const [masterRows] = await connection.execute<NityaMasterRow[]>(
      `SELECT s.id, s.seva_number, s.deity_id, d.name AS deity_name, s.seva_name, s.amount,
         s.token_prefix, s.minimum_amount, s.is_amount_editable, s.disable_seva_date
       FROM nitya_sevas s JOIN deities d ON d.id = s.deity_id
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
    const drafts: NityaSevaBookingItem[] = input.items.map((inputItem) => {
      const master = masters.get(inputItem.nityaSevaId)
      if (!master) throw new NityaSevaNotFoundError()
      const unitAmount = inputItem.customAmountRupees ?? Number(master.amount)
      if (!master.is_amount_editable && inputItem.customAmountRupees !== undefined) {
        throw new NityaSevaBookingValidationError(`${master.seva_name} has a fixed amount.`)
      }
      if (unitAmount < Number(master.minimum_amount)) {
        throw new NityaSevaBookingValidationError(`Amount for ${master.seva_name} cannot be below its minimum amount.`)
      }
      const unitPaise = Math.round(unitAmount * 100)
      const linePaise = unitPaise * inputItem.quantity
      if (!Number.isSafeInteger(unitPaise) || !Number.isSafeInteger(linePaise) ||
          !Number.isSafeInteger(totalPaise + linePaise) || totalPaise + linePaise > 99999999999999) {
        throw new NityaSevaBookingValidationError('The booking total is too large to process.')
      }
      totalPaise += linePaise
      return {
        id: randomUUID(),
        nityaSevaId: master.id,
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
      throw new NityaSevaBookingValidationError('Cash Received cannot exceed the total payment.')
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
        throw new NityaSevaBookingValidationError('The selected bank is not available. Choose an active bank and try again.')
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
    const tokenNumbers = await reserveMysqlNityaSevaTokenNumbers(connection, drafts.map((item) => item.nityaSevaId))
    const items = drafts.map((item, index) => ({ ...item, tokenNumber: tokenNumbers[index] }))
    const receiptNumber = await issueMysqlReceiptNumber(connection, 'NS', now)
    const receiptId = randomUUID()
    const totalAmount = totalPaise / 100
    const receivedAmount = receivedPaise / 100
    const balanceAmount = (totalPaise - receivedPaise) / 100
    const paymentStatus = statusFromBalance(totalPaise - receivedPaise, receivedPaise)
    await connection.execute(
      `INSERT INTO financial_receipts
       (id, receipt_type, receipt_number, financial_year_start, created_at, created_by_user_id,
        total_amount, status) VALUES (?, 'NS', ?, ?, ?, ?, ?, 'ACTIVE')`,
      [receiptId, receiptNumber, financialYearStartYear(now), now, createdByUserId ?? null, totalAmount.toFixed(2)],
    )
    await connection.execute(
      `INSERT INTO idempotency_requests
       (operation_scope, key_hash, request_fingerprint, receipt_id, created_at)
       VALUES ('nitya', ?, ?, ?, ?)`,
      [keyHash, Buffer.from(fingerprint, 'hex'), receiptId, now],
    )
    const encryptedPan = encryptSensitiveField(sevedar.panCardNumber)
    await connection.execute(
      `INSERT INTO nitya_seva_bookings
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
        `INSERT INTO nitya_seva_booking_items
         (id, receipt_id, nitya_seva_id, deity_id, deity_name_snapshot, seva_name_snapshot,
          token_prefix, token_number, performance_date, quantity, unit_amount, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.id, receiptId, item.nityaSevaId, item.deityId, item.deityName, item.sevaName,
          item.tokenPrefix, item.tokenNumber, item.performanceDate, item.quantity,
          item.unitAmountRupees.toFixed(2), item.totalAmountRupees.toFixed(2),
        ],
      )
    }
    const bankSnapshot = bankAccountNumber ? encryptSensitiveField(bankAccountNumber) : undefined
    const paymentId = randomUUID()
    await connection.execute(
      `INSERT INTO receipt_payments
       (id, receipt_id, mode, bank_id, bank_name_snapshot, bank_account_ciphertext,
        bank_account_nonce, bank_account_auth_tag, bank_account_key_version, total_amount,
        amount_received, balance_amount, payment_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        paymentId, receiptId, input.paymentMode, bankId, bankName,
        bankSnapshot?.ciphertext ?? null, bankSnapshot?.nonce ?? null,
        bankSnapshot?.authTag ?? null, bankSnapshot?.keyVersion ?? null,
        totalAmount.toFixed(2), receivedAmount.toFixed(2), balanceAmount.toFixed(2),
        paymentStatus, now,
      ],
    )
    const booking: StoredNityaSevaBooking = {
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
    return { booking: toPublicNityaSevaBooking(booking), created: true }
  }).catch(async (error: unknown) => {
    if (errorCode(error) !== 'ER_DUP_ENTRY') throw error
    const [rows] = await getMysqlPool().execute<IdempotencyRow[]>(
      `SELECT receipt_id, request_fingerprint FROM idempotency_requests
       WHERE operation_scope = 'nitya' AND key_hash = ?`,
      [keyHash],
    )
    const existing = rows[0]
    if (!existing) throw error
    if (!existing.request_fingerprint.equals(Buffer.from(fingerprint, 'hex'))) {
      throw new NityaSevaBookingConflictError()
    }
    const booking = (await readNityaSevaBookings(getMysqlPool(), existing.receipt_id))[0]
    if (!booking) throw new Error('The idempotency record references a missing Nitya Seva booking.')
    return { booking: toPublicNityaSevaBooking(booking), created: false }
  })
}
