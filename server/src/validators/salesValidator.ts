import type {
  NewSalesItem,
  NewSalesTransaction,
  NewSalesTransactionItem,
  SalesItemUpdate,
} from '../models/sales.js'
import { readPaymentBankId } from '../services/paymentBank.js'

export class SalesValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SalesValidationError'
  }
}

function asRecord(value: unknown, message: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new SalesValidationError(message)
  }
  return value as Record<string, unknown>
}

function rejectUnknownFields(input: Record<string, unknown>, allowed: string[], subject: string) {
  if (Object.keys(input).some((key) => !allowed.includes(key))) {
    throw new SalesValidationError(`${subject} contains an unsupported field.`)
  }
}

function readName(value: unknown): string {
  if (typeof value !== 'string') throw new SalesValidationError('Sales item name is required.')
  const name = value.trim().replace(/\s+/g, ' ')
  if (name.length === 0 || name.length > 120) {
    throw new SalesValidationError('Sales item name must be between 1 and 120 characters.')
  }
  return name
}

function readPrice(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 10_000_000 ||
    Math.round(value * 100) / 100 !== value
  ) {
    throw new SalesValidationError('Price must be a valid amount with at most two decimals.')
  }
  return value
}

function readGstPercent(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 100 ||
    Math.round(value * 100) / 100 !== value
  ) {
    throw new SalesValidationError('GST percentage must be between 0 and 100.')
  }
  return value
}

function readActive(value: unknown): boolean {
  if (typeof value !== 'boolean') {
    throw new SalesValidationError('Active status must be true or false.')
  }
  return value
}

export function parseNewSalesItem(value: unknown): NewSalesItem {
  const input = asRecord(value, 'A sales item is required.')
  rejectUnknownFields(input, ['name', 'priceRupees', 'gstPercent', 'isActive'], 'Sales item')
  return {
    name: readName(input.name),
    priceRupees: readPrice(input.priceRupees),
    gstPercent: readGstPercent(input.gstPercent),
    isActive: input.isActive === undefined ? true : readActive(input.isActive),
  }
}

export function parseSalesItemUpdate(value: unknown): SalesItemUpdate {
  const input = asRecord(value, 'A sales item update is required.')
  rejectUnknownFields(input, ['name', 'priceRupees', 'gstPercent', 'isActive'], 'Sales item')
  const update: SalesItemUpdate = {}
  if (input.name !== undefined) update.name = readName(input.name)
  if (input.priceRupees !== undefined) update.priceRupees = readPrice(input.priceRupees)
  if (input.gstPercent !== undefined) update.gstPercent = readGstPercent(input.gstPercent)
  if (input.isActive !== undefined) update.isActive = readActive(input.isActive)
  if (Object.keys(update).length === 0) {
    throw new SalesValidationError('Provide at least one sales item field to update.')
  }
  return update
}

function readTransactionItem(value: unknown): NewSalesTransactionItem {
  const item = asRecord(value, 'A sales item is required.')
  rejectUnknownFields(item, ['salesItemId', 'quantity'], 'Sales bill item')
  if (
    typeof item.salesItemId !== 'string' ||
    item.salesItemId.trim().length === 0 ||
    item.salesItemId.length > 120
  ) {
    throw new SalesValidationError('A sales item must be selected for each bill line.')
  }
  if (
    typeof item.quantity !== 'number' ||
    !Number.isSafeInteger(item.quantity) ||
    item.quantity < 1
  ) {
    throw new SalesValidationError('Quantity must be a positive whole number.')
  }
  return { salesItemId: item.salesItemId.trim(), quantity: item.quantity }
}

export function parseNewSalesTransaction(value: unknown): NewSalesTransaction {
  const input = asRecord(value, 'A sales bill request is required.')
  rejectUnknownFields(
    input,
    ['idempotencyKey', 'paymentMethod', 'bankId', 'items'],
    'Sales bill request',
  )

  if (
    typeof input.idempotencyKey !== 'string' ||
    !/^[A-Za-z0-9._:-]{1,128}$/.test(input.idempotencyKey)
  ) {
    throw new SalesValidationError('A valid bill request key is required.')
  }
  if (input.paymentMethod !== 'cash' && input.paymentMethod !== 'upi') {
    throw new SalesValidationError('Select Cash or UPI as the payment method.')
  }
  const bankId = readPaymentBankId(
    input.paymentMethod === 'upi',
    input.bankId,
    (message) => new SalesValidationError(message),
  )
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new SalesValidationError('Select at least one sales item.')
  }

  const items = input.items.map(readTransactionItem)
  if (new Set(items.map((item) => item.salesItemId)).size !== items.length) {
    throw new SalesValidationError('Each sales item can appear only once in the bill.')
  }

  return {
    idempotencyKey: input.idempotencyKey,
    paymentMethod: input.paymentMethod,
    ...(bankId ? { bankId } : {}),
    items,
  }
}
