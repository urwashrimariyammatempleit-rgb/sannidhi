import type { RowDataPacket } from 'mysql2'
import { withMysqlTransaction } from '../config/mysql.js'

type ReceiptType = 'NS' | 'SHW' | 'DO' | 'MR' | 'CP' | 'SAL' | 'HB'
type ReceiptRow = RowDataPacket & {
  id: string
  receipt_number: string
  status: 'ACTIVE' | 'CANCELLED'
  cancelled_at: Date | string | null
  cancelled_by_user_id: string | null
  cancellation_reason: string | null
}

const receiptTypes: Record<string, ReceiptType> = {
  nitya: 'NS',
  shashwatha: 'SHW',
  donation: 'DO',
  miscellaneous: 'MR',
  coupons: 'CP',
  sales: 'SAL',
  hall: 'HB',
}

export class ReceiptCancellationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ReceiptCancellationError'
  }
}

function asIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid receipt cancellation date.')
  return date.toISOString()
}

function cancellationResult(row: ReceiptRow): Record<string, unknown> {
  return {
    id: row.id,
    receiptNumber: row.receipt_number,
    status: row.status,
    ...(row.cancelled_at ? { cancelledAt: asIsoString(row.cancelled_at) } : {}),
    ...(row.cancelled_by_user_id ? { cancelledByUserId: row.cancelled_by_user_id } : {}),
    ...(row.cancellation_reason ? { cancellationReason: row.cancellation_reason } : {}),
  }
}

export async function cancelReceipt(
  module: string,
  receiptId: string,
  cancelledByUserId: string,
  reason: string,
): Promise<Record<string, unknown>> {
  const receiptType = receiptTypes[module]
  if (!receiptType) throw new ReceiptCancellationError('Unknown receipt module.')
  if (!receiptId) throw new ReceiptCancellationError('A valid receipt ID is required.')
  if (reason.length > 1000) throw new ReceiptCancellationError('Cancellation reason cannot exceed 1000 characters.')

  return withMysqlTransaction(async (connection) => {
    const [rows] = await connection.execute<ReceiptRow[]>(
      `SELECT id, receipt_number, status, cancelled_at, cancelled_by_user_id,
         cancellation_reason FROM financial_receipts
       WHERE id = ? AND receipt_type = ? FOR UPDATE`,
      [receiptId, receiptType],
    )
    const receipt = rows[0]
    if (!receipt) throw new ReceiptCancellationError('Receipt not found.')
    if (receipt.status === 'CANCELLED') return cancellationResult(receipt)

    const cancelledAt = new Date()
    const cancellationReason = reason.trim() || 'Cancelled from ERP report'
    await connection.execute(
      `UPDATE financial_receipts SET status = 'CANCELLED', cancelled_at = ?,
       cancelled_by_user_id = ?, cancellation_reason = ?
       WHERE id = ? AND status = 'ACTIVE'`,
      [cancelledAt, cancelledByUserId, cancellationReason, receiptId],
    )
    await connection.execute(
      `INSERT INTO receipt_cancellation_events
       (receipt_id, cancelled_by_user_id, cancelled_at, reason) VALUES (?, ?, ?, ?)`,
      [receiptId, cancelledByUserId, cancelledAt, cancellationReason],
    )
    if (receiptType === 'HB') {
      await connection.execute(
        'DELETE FROM hall_booking_slot_claims WHERE receipt_id = ?',
        [receiptId],
      )
    }
    return cancellationResult({
      ...receipt,
      status: 'CANCELLED',
      cancelled_at: cancelledAt,
      cancelled_by_user_id: cancelledByUserId,
      cancellation_reason: cancellationReason,
    })
  })
}
