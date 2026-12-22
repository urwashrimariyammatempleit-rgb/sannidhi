import { createHash, randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { Pool, PoolConnection } from 'mysql2/promise'
import type {
  HallBooking,
  HallBookingLine,
  HallBookingPaymentStatus,
  NewHallBooking,
} from '../models/hallBooking.js'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'
import { decryptSensitiveField, encryptSensitiveField } from '../utils/sensitiveData.js'
import { financialYearStartYear, issueMysqlReceiptNumber } from './mysqlSequences.js'

type HallBookingRow = RowDataPacket & {
  receipt_id: string
  created_by_user_id: string | null
  cancelled_at: Date | string | null
  cancelled_by_user_id: string | null
  cancellation_reason: string | null
  receipt_number: string
  created_at: Date | string
  receipt_status: 'ACTIVE' | 'CANCELLED'
  total_amount: string | number
  booking_date: Date | string
  event_name: string
  first_name: string
  last_name: string
  mobile_number: string
  city: string
  pincode: string
  address: string
  comments: string
  rent_amount: string | number
  cgst_amount: string | number
  sgst_amount: string | number
  amount_paid: string | number
  balance_amount: string | number
  booking_payment_status: string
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
  line_id: number | null
  hall_id: string | null
  hall_name_snapshot: string | null
  floor_id: string | null
  floor_name_snapshot: string | null
  charge_id: string | null
  charge_name_snapshot: string | null
  base_amount: string | number | null
  cgst_percent: string | number | null
  line_cgst_amount: string | number | null
  sgst_percent: string | number | null
  line_sgst_amount: string | number | null
  line_total: string | number | null
}
type IdempotencyRow = RowDataPacket & {
  receipt_id: string
  request_fingerprint: Buffer
}
type HallRow = RowDataPacket & {
  id: string
  name: string
  floor_id: string
  floor_name_snapshot: string
}
type HallChargeRow = RowDataPacket & {
  id: string
  hall_id: string
  hall_name_snapshot: string
  charge_name: string
  amount: string | number
  cgst_percent: string | number
  sgst_percent: string | number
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

export class HallBookingValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HallBookingValidationError'
  }
}

export class HallBookingConflictError extends Error {
  constructor(message = 'The booking could not be saved because a selected hall is already booked for this date.') {
    super(message)
    this.name = 'HallBookingConflictError'
  }
}

export class HallBookingNotFoundError extends Error {
  constructor() {
    super('Hall booking not found.')
    this.name = 'HallBookingNotFoundError'
  }
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

function asIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid Hall booking date.')
  return date.toISOString()
}

function dateOnly(value: Date | string): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return value.slice(0, 10)
}

function dateKey(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : ''
}

function toPaise(value: string | number): number {
  const amount = typeof value === 'number' ? value : Number(value)
  const paise = Math.round(amount * 100)
  if (!Number.isFinite(amount) || !Number.isSafeInteger(paise)) {
    throw new HallBookingValidationError('A configured hall amount is invalid.')
  }
  return paise
}

function statusFromBalance(balancePaise: number, amountPaidPaise: number): HallBookingPaymentStatus {
  if (balancePaise === 0) return 'PAID'
  return amountPaidPaise > 0 ? 'PARTIAL' : 'UNPAID'
}

function fingerprint(input: NewHallBooking): string {
  return createHash('sha256').update(JSON.stringify({
    bookingDate: input.bookingDate,
    eventName: input.eventName,
    firstName: input.firstName,
    lastName: input.lastName,
    mobileNumber: input.mobileNumber,
    city: input.city,
    pincode: input.pincode,
    address: input.address,
    comments: input.comments,
    hallIds: [...input.hallIds].sort(),
    paymentMode: input.paymentMode,
    bankId: input.bankId ?? null,
    transactionReference: input.transactionReference ?? null,
    chequeNumber: input.chequeNumber ?? null,
    chequeDate: input.chequeDate ?? null,
    amountPaidRupees: input.amountPaidRupees,
  })).digest('hex')
}

function rowsToBookings(rows: HallBookingRow[]): HallBooking[] {
  const grouped = new Map<string, HallBooking>()
  for (const row of rows) {
    let booking = grouped.get(row.receipt_id)
    if (!booking) {
      if (!row.payment_mode) throw new Error('A Hall booking is missing its payment record.')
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
        bookingDate: dateOnly(row.booking_date),
        eventName: row.event_name,
        firstName: row.first_name,
        lastName: row.last_name,
        mobileNumber: row.mobile_number,
        city: row.city,
        pincode: row.pincode,
        address: row.address,
        comments: row.comments,
        lines: [],
        rentAmountRupees: Number(row.rent_amount),
        cgstAmountRupees: Number(row.cgst_amount),
        sgstAmountRupees: Number(row.sgst_amount),
        totalAmountRupees: Number(row.total_amount),
        paymentMode: row.payment_mode as HallBooking['paymentMode'],
        ...(row.bank_id ? { bankId: row.bank_id } : {}),
        ...(row.bank_name_snapshot ? { bankName: row.bank_name_snapshot } : {}),
        ...(bankAccountNumber ? { bankAccountNumber } : {}),
        ...(row.transaction_reference ? { transactionReference: row.transaction_reference } : {}),
        ...(row.cheque_number ? { chequeNumber: row.cheque_number } : {}),
        ...(row.cheque_date ? { chequeDate: dateOnly(row.cheque_date) } : {}),
        amountPaidRupees: Number(row.amount_paid),
        balanceAmountRupees: Number(row.balance_amount),
        paymentStatus: row.booking_payment_status as HallBookingPaymentStatus,
        createdAt: asIsoString(row.created_at),
      }
      grouped.set(row.receipt_id, booking)
    }
    if (row.line_id !== null) {
      if (
        !row.hall_id || !row.hall_name_snapshot || !row.floor_id || !row.floor_name_snapshot ||
        !row.charge_id || !row.charge_name_snapshot || row.base_amount === null ||
        row.cgst_percent === null || row.line_cgst_amount === null ||
        row.sgst_percent === null || row.line_sgst_amount === null || row.line_total === null
      ) {
        throw new Error('A Hall booking has an incomplete charge line.')
      }
      booking.lines.push({
        hallId: row.hall_id,
        hallName: row.hall_name_snapshot,
        floorId: row.floor_id,
        floorName: row.floor_name_snapshot,
        chargeId: row.charge_id,
        chargeName: row.charge_name_snapshot,
        baseAmountRupees: Number(row.base_amount),
        cgstPercent: Number(row.cgst_percent),
        cgstAmountRupees: Number(row.line_cgst_amount),
        sgstPercent: Number(row.sgst_percent),
        sgstAmountRupees: Number(row.line_sgst_amount),
        lineTotalRupees: Number(row.line_total),
      })
    }
  }
  return [...grouped.values()]
}

export async function readHallBookings(
  executor: Pool | PoolConnection = getMysqlPool(),
  receiptId?: string,
): Promise<HallBooking[]> {
  const where = receiptId ? 'WHERE r.receipt_type = ? AND r.id = ?' : 'WHERE r.receipt_type = ?'
  const values = receiptId ? ['HB', receiptId] : ['HB']
  const [rows] = await executor.execute<HallBookingRow[]>(
    `SELECT r.id AS receipt_id, r.created_by_user_id, r.cancelled_at, r.cancelled_by_user_id,
       r.cancellation_reason, r.receipt_number, r.created_at, r.status AS receipt_status,
       r.total_amount, h.booking_date, h.event_name, h.first_name, h.last_name,
       h.mobile_number, h.city, h.pincode, h.address, h.comments, h.rent_amount,
       h.cgst_amount, h.sgst_amount, h.amount_paid, h.balance_amount,
       h.payment_status AS booking_payment_status, p.mode AS payment_mode, p.bank_id,
       p.bank_name_snapshot, p.bank_account_ciphertext, p.bank_account_nonce,
       p.bank_account_auth_tag, p.bank_account_key_version, p.transaction_reference,
       p.cheque_number, p.cheque_date, l.id AS line_id, l.hall_id, l.hall_name_snapshot,
       l.floor_id, l.floor_name_snapshot, l.charge_id, l.charge_name_snapshot,
       l.base_amount, l.cgst_percent, l.cgst_amount AS line_cgst_amount,
       l.sgst_percent, l.sgst_amount AS line_sgst_amount, l.line_total
     FROM financial_receipts r
     JOIN hall_bookings h ON h.receipt_id = r.id
     LEFT JOIN hall_booking_lines l ON l.receipt_id = r.id
     LEFT JOIN receipt_payments p ON p.receipt_id = r.id
     ${where}
     ORDER BY r.created_at DESC, r.id, l.id`,
    values,
  )
  return rowsToBookings(rows)
}

export async function listHallBookings(): Promise<HallBooking[]> {
  return readHallBookings()
}

export async function getHallBookedDates(fromDate: string, toDate: string): Promise<Record<string, string[]>> {
  const from = dateKey(fromDate)
  const to = dateKey(toDate)
  if (!from || !to || to < from) return {}
  const [rows] = await getMysqlPool().execute<Array<RowDataPacket & {
    booking_date: Date | string
    hall_id: string
  }>>(
    `SELECT booking_date, hall_id FROM hall_booking_slot_claims
     WHERE booking_date BETWEEN ? AND ? ORDER BY booking_date, hall_id`,
    [from, to],
  )
  const result: Record<string, string[]> = {}
  for (const row of rows) {
    const key = dateOnly(row.booking_date)
    result[key] = [...(result[key] ?? []), row.hall_id]
  }
  return result
}

export function createHallBooking(
  input: NewHallBooking,
  createdByUserId?: string,
): Promise<{ booking: HallBooking; created: boolean }> {
  const fingerprintHash = fingerprint(input)
  const keyHash = createHash('sha256').update(input.idempotencyKey, 'utf8').digest()
  return withMysqlTransaction(async (connection) => {
    const bookingDate = dateKey(input.bookingDate)
    if (!bookingDate) throw new HallBookingValidationError('A valid booking date is required.')
    if (!input.idempotencyKey.trim() || input.idempotencyKey.length > 120) {
      throw new HallBookingValidationError('A booking idempotency key is required.')
    }
    const validModes = ['CASH', 'CHEQUE', 'ONLINE', 'POS', 'ADVANCE_BOOKING', 'PARTIAL_PAYMENT']
    if (!validModes.includes(input.paymentMode)) {
      throw new HallBookingValidationError('A valid payment mode is required.')
    }
    if (!input.eventName.trim() || !input.firstName.trim() || !input.lastName.trim()) {
      throw new HallBookingValidationError('Event name, first name and last name are required.')
    }
    if (input.eventName.length > 240 || input.firstName.length > 160 || input.lastName.length > 160) {
      throw new HallBookingValidationError('Event and customer names exceed the allowed length.')
    }
    if (!input.mobileNumber.trim() || !/^\d{10}$/.test(input.mobileNumber.trim())) {
      throw new HallBookingValidationError('A valid 10-digit mobile number is required.')
    }
    if (!input.city.trim() || input.city.length > 160 || !input.address.trim()) {
      throw new HallBookingValidationError('City and address are required.')
    }
    if (input.pincode.length > 32 || input.comments.length > 60000) {
      throw new HallBookingValidationError('Pincode or comments exceed the allowed length.')
    }
    if (!input.hallIds.length) throw new HallBookingValidationError('Select at least one hall.')
    const uniqueHallIds = [...new Set(input.hallIds)].sort()

    const [existingRows] = await connection.execute<IdempotencyRow[]>(
      `SELECT receipt_id, request_fingerprint FROM idempotency_requests
       WHERE operation_scope = 'hall' AND key_hash = ? FOR UPDATE`,
      [keyHash],
    )
    const existing = existingRows[0]
    if (existing) {
      if (!existing.request_fingerprint.equals(Buffer.from(fingerprintHash, 'hex'))) {
        throw new HallBookingConflictError('This booking request key was already used for different details.')
      }
      const booking = (await readHallBookings(connection, existing.receipt_id))[0]
      if (!booking) throw new Error('The idempotency record references a missing Hall booking.')
      return { booking, created: false }
    }

    const [hallRows] = await connection.execute<HallRow[]>(
      `SELECT h.id, h.name, h.floor_id, h.floor_name_snapshot
       FROM halls h WHERE h.id IN (${uniqueHallIds.map(() => '?').join(', ')})
       ORDER BY h.id FOR UPDATE`,
      uniqueHallIds,
    )
    const halls = new Map(hallRows.map((hall) => [hall.id, hall]))
    if (halls.size !== uniqueHallIds.length) {
      throw new HallBookingValidationError('A selected hall no longer exists.')
    }
    const [chargeRows] = await connection.execute<HallChargeRow[]>(
      `SELECT id, hall_id, hall_name_snapshot, charge_name, amount, cgst_percent, sgst_percent
       FROM hall_charges WHERE hall_id IN (${uniqueHallIds.map(() => '?').join(', ')})
       ORDER BY hall_id, id FOR UPDATE`,
      uniqueHallIds,
    )
    const chargesByHall = new Map<string, HallChargeRow[]>()
    for (const charge of chargeRows) {
      chargesByHall.set(charge.hall_id, [...(chargesByHall.get(charge.hall_id) ?? []), charge])
    }

    const lines: HallBookingLine[] = []
    let rentPaise = 0
    let cgstPaise = 0
    let sgstPaise = 0
    for (const hallId of uniqueHallIds) {
      const hall = halls.get(hallId)
      if (!hall) throw new HallBookingValidationError('A selected hall no longer exists.')
      const hallCharges = chargesByHall.get(hallId) ?? []
      if (!hallCharges.length) {
        throw new HallBookingValidationError(`No booking charges are configured for ${hall.name}.`)
      }
      for (const charge of hallCharges) {
        const base = toPaise(charge.amount)
        const cgstPercent = Number(charge.cgst_percent)
        const sgstPercent = Number(charge.sgst_percent)
        if (!Number.isFinite(cgstPercent) || !Number.isFinite(sgstPercent)) {
          throw new HallBookingValidationError('A configured hall tax rate is invalid.')
        }
        const cgst = Math.round(base * cgstPercent / 100)
        const sgst = Math.round(base * sgstPercent / 100)
        if (![cgst, sgst, base + cgst + sgst].every(Number.isSafeInteger)) {
          throw new HallBookingValidationError('The selected hall charges are too large to process.')
        }
        rentPaise += base
        cgstPaise += cgst
        sgstPaise += sgst
        lines.push({
          hallId: hall.id,
          hallName: charge.hall_name_snapshot,
          floorId: hall.floor_id,
          floorName: hall.floor_name_snapshot,
          chargeId: charge.id,
          chargeName: charge.charge_name,
          baseAmountRupees: base / 100,
          cgstPercent,
          cgstAmountRupees: cgst / 100,
          sgstPercent,
          sgstAmountRupees: sgst / 100,
          lineTotalRupees: (base + cgst + sgst) / 100,
        })
      }
    }
    const totalPaise = rentPaise + cgstPaise + sgstPaise
    if (![rentPaise, cgstPaise, sgstPaise, totalPaise].every(Number.isSafeInteger) ||
        totalPaise > 99999999999999) {
      throw new HallBookingValidationError('The booking total is too large to process.')
    }
    const paidPaise = Math.round(Number(input.amountPaidRupees) * 100)
    if (!Number.isSafeInteger(paidPaise) || paidPaise < 0 || paidPaise > totalPaise) {
      throw new HallBookingValidationError('Amount paid cannot be negative or greater than the total payment.')
    }
    const balancePaise = totalPaise - paidPaise
    const paymentStatus = statusFromBalance(balancePaise, paidPaise)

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
        throw new HallBookingValidationError('The selected bank is not available. Choose an active bank and try again.')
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

    const now = new Date()
    const receiptNumber = await issueMysqlReceiptNumber(connection, 'HB', now)
    const receiptId = randomUUID()
    const totalAmountRupees = totalPaise / 100
    await connection.execute(
      `INSERT INTO financial_receipts
       (id, receipt_type, receipt_number, financial_year_start, created_at, created_by_user_id,
        total_amount, status) VALUES (?, 'HB', ?, ?, ?, ?, ?, 'ACTIVE')`,
      [
        receiptId,
        receiptNumber,
        financialYearStartYear(now),
        now,
        createdByUserId ?? null,
        totalAmountRupees.toFixed(2),
      ],
    )
    await connection.execute(
      `INSERT INTO idempotency_requests
       (operation_scope, key_hash, request_fingerprint, receipt_id, created_at)
       VALUES ('hall', ?, ?, ?, ?)`,
      [keyHash, Buffer.from(fingerprintHash, 'hex'), receiptId, now],
    )
    await connection.execute(
      `INSERT INTO hall_bookings
       (receipt_id, booking_date, event_name, first_name, last_name, mobile_number, city,
        pincode, address, comments, rent_amount, cgst_amount, sgst_amount, amount_paid,
        balance_amount, payment_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        receiptId, bookingDate, input.eventName.trim(), input.firstName.trim(),
        input.lastName.trim(), input.mobileNumber.trim(), input.city.trim(),
        input.pincode.trim(), input.address.trim(), input.comments.trim(),
        (rentPaise / 100).toFixed(2), (cgstPaise / 100).toFixed(2),
        (sgstPaise / 100).toFixed(2), (paidPaise / 100).toFixed(2),
        (balancePaise / 100).toFixed(2), paymentStatus,
      ],
    )
    for (const line of lines) {
      await connection.execute(
        `INSERT INTO hall_booking_lines
         (receipt_id, hall_id, hall_name_snapshot, floor_id, floor_name_snapshot,
          charge_id, charge_name_snapshot, base_amount, cgst_percent, cgst_amount,
          sgst_percent, sgst_amount, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          receiptId, line.hallId, line.hallName, line.floorId, line.floorName,
          line.chargeId, line.chargeName, line.baseAmountRupees.toFixed(2),
          line.cgstPercent.toFixed(2), line.cgstAmountRupees.toFixed(2),
          line.sgstPercent.toFixed(2), line.sgstAmountRupees.toFixed(2),
          line.lineTotalRupees.toFixed(2),
        ],
      )
    }
    for (const hallId of uniqueHallIds) {
      await connection.execute(
        `INSERT INTO hall_booking_slot_claims (hall_id, booking_date, receipt_id)
         VALUES (?, ?, ?)`,
        [hallId, bookingDate, receiptId],
      )
    }
    const encryptedBank = bankAccountNumber ? encryptSensitiveField(bankAccountNumber) : undefined
    await connection.execute(
      `INSERT INTO receipt_payments
       (id, receipt_id, mode, bank_id, bank_name_snapshot, bank_account_ciphertext,
        bank_account_nonce, bank_account_auth_tag, bank_account_key_version,
        transaction_reference, cheque_number, cheque_date, total_amount, amount_received,
        balance_amount, payment_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        randomUUID(), receiptId, input.paymentMode, bankId, bankName,
        encryptedBank?.ciphertext ?? null, encryptedBank?.nonce ?? null,
        encryptedBank?.authTag ?? null, encryptedBank?.keyVersion ?? null,
        input.transactionReference?.trim() || null, input.chequeNumber?.trim() || null,
        input.chequeDate || null, totalAmountRupees.toFixed(2), (paidPaise / 100).toFixed(2),
        (balancePaise / 100).toFixed(2), paymentStatus, now,
      ],
    )
    const booking: HallBooking = {
      id: receiptId,
      ...(createdByUserId ? { createdByUserId } : {}),
      status: 'ACTIVE',
      receiptNumber,
      bookingDate,
      eventName: input.eventName.trim(),
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      mobileNumber: input.mobileNumber.trim(),
      city: input.city.trim(),
      pincode: input.pincode.trim(),
      address: input.address.trim(),
      comments: input.comments.trim(),
      lines,
      rentAmountRupees: rentPaise / 100,
      cgstAmountRupees: cgstPaise / 100,
      sgstAmountRupees: sgstPaise / 100,
      totalAmountRupees,
      paymentMode: input.paymentMode,
      ...(bankId ? { bankId } : {}),
      ...(bankName ? { bankName } : {}),
      ...(bankAccountNumber ? { bankAccountNumber } : {}),
      ...(input.transactionReference ? { transactionReference: input.transactionReference } : {}),
      ...(input.chequeNumber ? { chequeNumber: input.chequeNumber } : {}),
      ...(input.chequeDate ? { chequeDate: input.chequeDate } : {}),
      amountPaidRupees: paidPaise / 100,
      balanceAmountRupees: balancePaise / 100,
      paymentStatus,
      createdAt: now.toISOString(),
    }
    return { booking, created: true }
  }).catch(async (error: unknown) => {
    if (errorCode(error) !== 'ER_DUP_ENTRY') throw error
    const [rows] = await getMysqlPool().execute<IdempotencyRow[]>(
      `SELECT receipt_id, request_fingerprint FROM idempotency_requests
       WHERE operation_scope = 'hall' AND key_hash = ?`,
      [keyHash],
    )
    const existing = rows[0]
    if (!existing) throw new HallBookingConflictError()
    if (!existing.request_fingerprint.equals(Buffer.from(fingerprintHash, 'hex'))) {
      throw new HallBookingConflictError('This booking request key was already used for different details.')
    }
    const booking = (await readHallBookings(getMysqlPool(), existing.receipt_id))[0]
    if (!booking) throw new Error('The idempotency record references a missing Hall booking.')
    return { booking, created: false }
  })
}
