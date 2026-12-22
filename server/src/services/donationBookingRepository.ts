import { createHash, randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { Pool, PoolConnection } from 'mysql2/promise'
import type {
  DonationBooking,
  DonationBookingItem,
  DonationPaymentStatus,
  NewDonationBooking,
  StoredDonationBooking,
} from '../models/donationBooking.js'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'
import { decryptSensitiveField, encryptSensitiveField } from '../utils/sensitiveData.js'
import { DonationBookingValidationError } from '../validators/donationBookingValidator.js'
import { financialYearStartYear, issueMysqlReceiptNumber } from './mysqlSequences.js'
import { SevedarNotFoundError } from './sevedarRepository.js'

type DonationRow = RowDataPacket & {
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
  donation_in: string | null
  remarks: string | null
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
  donation_type_id: string
  donation_type_snapshot: string
  quantity: number
  unit_amount: string | number
  line_total: string | number
  is_corpus_fund: number | boolean
  ledger_name_snapshot: string
  link_with_inventory: number | boolean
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
type DonationTypeRow = RowDataPacket & {
  id: string
  donation_type: string
  is_corpus_fund: number | boolean
  ledger_name: string
  link_with_inventory: number | boolean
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

export class DonationBookingConflictError extends Error {
  constructor() {
    super('This booking request key was already used for different donation details.')
    this.name = 'DonationBookingConflictError'
  }
}

export class DonationBookingNotFoundError extends Error {
  constructor() {
    super('Donation booking not found.')
    this.name = 'DonationBookingNotFoundError'
  }
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

function asIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid donation receipt date.')
  return date.toISOString()
}

function requestFingerprint(input: NewDonationBooking): string {
  const canonicalInput = {
    sevedarId: input.sevedarId,
    donationIn: input.donationIn,
    remarks: input.remarks,
    paymentMode: input.paymentMode,
    ...(input.bankId ? { bankId: input.bankId } : {}),
    items: input.items,
  }
  return createHash('sha256').update(JSON.stringify(canonicalInput)).digest('hex')
}

function statusFromBalance(balancePaise: number, amountReceivedPaise: number): DonationPaymentStatus {
  if (balancePaise === 0) return 'PAID'
  return amountReceivedPaise > 0 ? 'PARTIAL' : 'UNPAID'
}

function sevedarPan(row: Pick<
  DonationRow,
  'sevedar_pan_ciphertext' | 'sevedar_pan_nonce' | 'sevedar_pan_auth_tag' | 'sevedar_pan_key_version'
>): string {
  return decryptSensitiveField({
    ciphertext: row.sevedar_pan_ciphertext,
    nonce: row.sevedar_pan_nonce,
    authTag: row.sevedar_pan_auth_tag,
    keyVersion: row.sevedar_pan_key_version,
  })
}

function donationRowsToStored(rows: DonationRow[]): StoredDonationBooking[] {
  const grouped = new Map<string, StoredDonationBooking>()
  for (const row of rows) {
    let booking = grouped.get(row.receipt_id)
    if (!booking) {
      if (!row.payment_id || !row.payment_mode || row.payment_total === null ||
          row.amount_received === null || row.balance_amount === null ||
          !row.payment_status || !row.payment_created_at) {
        throw new Error('A donation receipt is missing its payment record.')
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
          panCardNumber: sevedarPan(row),
          familyCode: row.sevedar_family_code_snapshot,
        },
        donationIn: row.donation_in === 'AMOUNT' ? 'AMOUNT' : undefined,
        remarks: row.remarks ?? '',
        items: [],
        totalAmountRupees: Number(row.total_amount),
        payment: {
          id: row.payment_id,
          mode: row.payment_mode as StoredDonationBooking['payment']['mode'],
          ...(row.bank_id ? { bankId: row.bank_id } : {}),
          ...(row.bank_name_snapshot ? { bankName: row.bank_name_snapshot } : {}),
          ...(bankAccountNumber ? { bankAccountNumber } : {}),
          ...(row.transaction_reference ? { transactionReference: row.transaction_reference } : {}),
          ...(row.cheque_number ? { chequeNumber: row.cheque_number } : {}),
          ...(row.cheque_date ? { chequeDate: asIsoString(row.cheque_date).slice(0, 10) } : {}),
          totalAmountRupees: Number(row.payment_total),
          amountReceivedRupees: Number(row.amount_received),
          balanceAmountRupees: Number(row.balance_amount),
          status: row.payment_status as DonationPaymentStatus,
          createdAt: asIsoString(row.payment_created_at),
        },
        idempotencyKey: '',
        requestFingerprint: '',
      }
      grouped.set(row.receipt_id, booking)
    }
    booking.items.push({
      id: row.item_id,
      donationTypeId: row.donation_type_id,
      donationType: row.donation_type_snapshot,
      quantity: Number(row.quantity),
      unitAmountRupees: Number(row.unit_amount),
      totalAmountRupees: Number(row.line_total),
      isCorpusFund: Boolean(row.is_corpus_fund),
      ledgerName: row.ledger_name_snapshot,
      linkWithInventory: Boolean(row.link_with_inventory),
    })
  }
  return [...grouped.values()]
}

export async function readDonationBookings(
  executor: Pool | PoolConnection = getMysqlPool(),
  receiptId?: string,
): Promise<StoredDonationBooking[]> {
  const where = receiptId ? 'WHERE r.receipt_type = ? AND r.id = ?' : 'WHERE r.receipt_type = ?'
  const values = receiptId ? ['DO', receiptId] : ['DO']
  const [rows] = await executor.execute<DonationRow[]>(
    `SELECT r.id AS receipt_id, r.created_by_user_id, r.cancelled_at, r.cancelled_by_user_id,
       r.cancellation_reason, r.receipt_number, r.created_at, r.status AS receipt_status,
       r.total_amount, d.sevedar_id, d.sevedar_first_name_snapshot, d.sevedar_last_name_snapshot,
       d.sevedar_mobile_snapshot, d.sevedar_address_snapshot, d.sevedar_pan_ciphertext,
       d.sevedar_pan_nonce, d.sevedar_pan_auth_tag, d.sevedar_pan_key_version,
       d.sevedar_family_code_snapshot, d.donation_in, d.remarks, p.id AS payment_id,
       p.mode AS payment_mode, p.bank_id, p.bank_name_snapshot, p.bank_account_ciphertext,
       p.bank_account_nonce, p.bank_account_auth_tag, p.bank_account_key_version,
       p.transaction_reference, p.cheque_number, p.cheque_date, p.total_amount AS payment_total,
       p.amount_received, p.balance_amount, p.payment_status, p.created_at AS payment_created_at,
       i.id AS item_id, i.donation_type_id, i.donation_type_snapshot, i.quantity, i.unit_amount,
       i.line_total, i.is_corpus_fund, i.ledger_name_snapshot, i.link_with_inventory
     FROM financial_receipts r
     JOIN donation_bookings d ON d.receipt_id = r.id
     JOIN donation_booking_items i ON i.receipt_id = r.id
     LEFT JOIN receipt_payments p ON p.receipt_id = r.id
     ${where}
     ORDER BY r.created_at DESC, r.id, i.id`,
    values,
  )
  return donationRowsToStored(rows)
}

export function toPublicDonationBooking(booking: StoredDonationBooking): DonationBooking {
  const {
    idempotencyKey: _idempotencyKey,
    requestFingerprint: _requestFingerprint,
    items,
    ...publicBooking
  } = booking
  return {
    ...publicBooking,
    items: items.map((item) => ({
      id: item.id,
      donationTypeId: item.donationTypeId,
      donationType: item.donationType,
      quantity: item.quantity,
      unitAmountRupees: item.unitAmountRupees,
      totalAmountRupees: item.totalAmountRupees,
      isCorpusFund: item.isCorpusFund,
      ledgerName: item.ledgerName,
      linkWithInventory: item.linkWithInventory,
    })),
  }
}

export async function listDonationBookings(): Promise<DonationBooking[]> {
  return (await readDonationBookings()).map(toPublicDonationBooking)
}

export async function getDonationBookingById(bookingId: string): Promise<DonationBooking | undefined> {
  const booking = (await readDonationBookings(getMysqlPool(), bookingId))[0]
  return booking ? toPublicDonationBooking(booking) : undefined
}

export function createDonationBooking(
  input: NewDonationBooking,
  createdByUserId?: string,
): Promise<{ booking: DonationBooking; created: boolean }> {
  const fingerprint = requestFingerprint(input)
  const keyHash = createHash('sha256').update(input.idempotencyKey, 'utf8').digest()
  return withMysqlTransaction(async (connection) => {
    const [existingRows] = await connection.execute<IdempotencyRow[]>(
      `SELECT receipt_id, request_fingerprint FROM idempotency_requests
       WHERE operation_scope = 'donation' AND key_hash = ? FOR UPDATE`,
      [keyHash],
    )
    const existing = existingRows[0]
    if (existing) {
      if (!existing.request_fingerprint.equals(Buffer.from(fingerprint, 'hex'))) {
        throw new DonationBookingConflictError()
      }
      const booking = (await readDonationBookings(connection, existing.receipt_id))[0]
      if (!booking) throw new Error('The idempotency record references a missing donation booking.')
      return { booking: toPublicDonationBooking(booking), created: false }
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
    const typeIds = input.items.map((item) => item.donationTypeId)
    const [typeRows] = await connection.execute<DonationTypeRow[]>(
      `SELECT id, donation_type, is_corpus_fund, ledger_name, link_with_inventory
       FROM donation_types WHERE id IN (${typeIds.map(() => '?').join(', ')}) FOR UPDATE`,
      typeIds,
    )
    const typeById = new Map(typeRows.map((type) => [type.id, type]))
    let totalPaise = 0
    const items: DonationBookingItem[] = input.items.map((item, index) => {
      const master = typeById.get(item.donationTypeId)
      if (!master) {
        throw new DonationBookingValidationError(`Donation Type for entry ${index + 1} no longer exists.`)
      }
      const amountPaise = Math.round(item.amountRupees * 100)
      if (
        !Number.isSafeInteger(amountPaise) ||
        amountPaise < 0 ||
        !Number.isSafeInteger(totalPaise + amountPaise) ||
        totalPaise + amountPaise > 99999999999999
      ) {
        throw new DonationBookingValidationError('The donation total is too large to process.')
      }
      totalPaise += amountPaise
      return {
        id: randomUUID(),
        donationTypeId: master.id,
        donationType: master.donation_type,
        quantity: 1,
        unitAmountRupees: amountPaise / 100,
        totalAmountRupees: amountPaise / 100,
        isCorpusFund: Boolean(master.is_corpus_fund),
        ledgerName: master.ledger_name,
        linkWithInventory: Boolean(master.link_with_inventory),
      }
    })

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
        throw new DonationBookingValidationError(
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
    const receiptNumber = await issueMysqlReceiptNumber(connection, 'DO', createdAt)
    const receiptId = randomUUID()
    const totalAmount = totalPaise / 100
    await connection.execute(
      `INSERT INTO financial_receipts
       (id, receipt_type, receipt_number, financial_year_start, created_at, created_by_user_id,
        total_amount, status) VALUES (?, 'DO', ?, ?, ?, ?, ?, 'ACTIVE')`,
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
       VALUES ('donation', ?, ?, ?, ?)`,
      [keyHash, Buffer.from(fingerprint, 'hex'), receiptId, createdAt],
    )
    const encryptedPan = encryptSensitiveField(sevedar.panCardNumber)
    await connection.execute(
      `INSERT INTO donation_bookings
       (receipt_id, sevedar_id, sevedar_first_name_snapshot, sevedar_last_name_snapshot,
        sevedar_mobile_snapshot, sevedar_address_snapshot, sevedar_pan_ciphertext,
        sevedar_pan_nonce, sevedar_pan_auth_tag, sevedar_pan_key_version,
        sevedar_family_code_snapshot, donation_in, remarks)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        input.donationIn,
        input.remarks,
      ],
    )
    for (const item of items) {
      await connection.execute(
        `INSERT INTO donation_booking_items
         (id, receipt_id, donation_type_id, donation_type_snapshot, quantity, unit_amount,
          line_total, is_corpus_fund, ledger_name_snapshot, link_with_inventory)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.id,
          receiptId,
          item.donationTypeId,
          item.donationType,
          item.quantity,
          item.unitAmountRupees.toFixed(2),
          item.totalAmountRupees.toFixed(2),
          item.isCorpusFund,
          item.ledgerName,
          item.linkWithInventory,
        ],
      )
    }
    const bankSnapshot = bankAccountNumber ? encryptSensitiveField(bankAccountNumber) : undefined
    const paymentStatus = statusFromBalance(0, totalPaise)
    const paymentId = randomUUID()
    await connection.execute(
      `INSERT INTO receipt_payments
       (id, receipt_id, mode, bank_id, bank_name_snapshot, bank_account_ciphertext,
        bank_account_nonce, bank_account_auth_tag, bank_account_key_version, total_amount,
        amount_received, balance_amount, payment_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '0.00', ?, ?)`,
      [
        paymentId,
        receiptId,
        input.paymentMode,
        bankId,
        bankName,
        bankSnapshot?.ciphertext ?? null,
        bankSnapshot?.nonce ?? null,
        bankSnapshot?.authTag ?? null,
        bankSnapshot?.keyVersion ?? null,
        totalAmount.toFixed(2),
        totalAmount.toFixed(2),
        paymentStatus,
        createdAt,
      ],
    )
    const booking: StoredDonationBooking = {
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
      donationIn: input.donationIn,
      remarks: input.remarks,
      items,
      totalAmountRupees: totalAmount,
      payment: {
        id: paymentId,
        mode: input.paymentMode,
        ...(bankId ? { bankId } : {}),
        ...(bankName ? { bankName } : {}),
        ...(bankAccountNumber ? { bankAccountNumber } : {}),
        totalAmountRupees: totalAmount,
        amountReceivedRupees: totalAmount,
        balanceAmountRupees: 0,
        status: paymentStatus,
        createdAt: createdAt.toISOString(),
      },
      idempotencyKey: input.idempotencyKey,
      requestFingerprint: fingerprint,
    }
    return { booking: toPublicDonationBooking(booking), created: true }
  }).catch(async (error: unknown) => {
    if (errorCode(error) !== 'ER_DUP_ENTRY') throw error
    const [rows] = await getMysqlPool().execute<IdempotencyRow[]>(
      `SELECT receipt_id, request_fingerprint FROM idempotency_requests
       WHERE operation_scope = 'donation' AND key_hash = ?`,
      [keyHash],
    )
    const existing = rows[0]
    if (!existing) throw error
    if (!existing.request_fingerprint.equals(Buffer.from(fingerprint, 'hex'))) {
      throw new DonationBookingConflictError()
    }
    const booking = (await readDonationBookings(getMysqlPool(), existing.receipt_id))[0]
    if (!booking) throw new Error('The idempotency record references a missing donation booking.')
    return { booking: toPublicDonationBooking(booking), created: false }
  })
}
