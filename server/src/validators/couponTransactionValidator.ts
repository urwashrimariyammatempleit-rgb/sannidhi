import type {
  NewCouponTransaction,
  NewCouponTransactionItem,
} from '../models/couponTransaction.js'

export class CouponTransactionValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CouponTransactionValidationError'
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new CouponTransactionValidationError('A payment request is required.')
  }

  return value as Record<string, unknown>
}

function readTransactionItem(value: unknown): NewCouponTransactionItem {
  const item = asRecord(value)
  if (Object.keys(item).some((key) => key !== 'couponId' && key !== 'quantity')) {
    throw new CouponTransactionValidationError('Payment item contains an unsupported field.')
  }

  if (
    typeof item.couponId !== 'string' ||
    item.couponId.trim().length === 0 ||
    item.couponId.length > 120
  ) {
    throw new CouponTransactionValidationError('A coupon must be selected for each payment item.')
  }

  if (
    typeof item.quantity !== 'number' ||
    !Number.isSafeInteger(item.quantity) ||
    item.quantity < 1
  ) {
    throw new CouponTransactionValidationError('Coupon quantity must be a positive whole number.')
  }

  return { couponId: item.couponId.trim(), quantity: item.quantity }
}

export function parseNewCouponTransaction(value: unknown): NewCouponTransaction {
  const input = asRecord(value)
  const allowedFields = new Set(['idempotencyKey', 'paymentMethod', 'bankId', 'items'])
  if (Object.keys(input).some((key) => !allowedFields.has(key))) {
    throw new CouponTransactionValidationError('Payment request contains an unsupported field.')
  }

  if (
    typeof input.idempotencyKey !== 'string' ||
    !/^[A-Za-z0-9._:-]{1,128}$/.test(input.idempotencyKey)
  ) {
    throw new CouponTransactionValidationError('A valid payment request key is required.')
  }

  if (input.paymentMethod !== 'cash' && input.paymentMethod !== 'upi') {
    throw new CouponTransactionValidationError('Select Cash or UPI as the payment method.')
  }

  let bankId: string | null = null
  if (input.paymentMethod === 'upi') {
    if (
      typeof input.bankId !== 'string' ||
      input.bankId.trim().length === 0 ||
      input.bankId.length > 120
    ) {
      throw new CouponTransactionValidationError('Select a bank for UPI payments.')
    }
    bankId = input.bankId.trim()
  } else if (input.bankId !== undefined && input.bankId !== null) {
    throw new CouponTransactionValidationError('A bank can only be selected for UPI payments.')
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new CouponTransactionValidationError('Select at least one coupon before payment.')
  }

  const items = input.items.map(readTransactionItem)
  if (new Set(items.map((item) => item.couponId)).size !== items.length) {
    throw new CouponTransactionValidationError('Each coupon can appear only once in the payment.')
  }

  return {
    idempotencyKey: input.idempotencyKey,
    paymentMethod: input.paymentMethod,
    bankId,
    items,
  }
}
