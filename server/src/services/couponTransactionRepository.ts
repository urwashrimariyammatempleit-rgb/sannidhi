import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { listCoupons } from './couponRepository.js'
import { findBank } from './bankRepository.js'
import { issueReceiptNumber, reserveCouponUnitNumbers } from './receiptNumberRepository.js'
import type {
  CouponTransaction,
  CouponTransactionItem,
  NewCouponTransaction,
  StoredCouponTransaction,
} from '../models/couponTransaction.js'
import { CouponTransactionValidationError } from '../validators/couponTransactionValidator.js'

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const transactionsFilePath = resolve(repositoryDirectory, '../../data/coupon-transactions.json')
const couponNumberPattern = /^C[1-9]\d{0,4}-\d{6,}$/

let writeQueue: Promise<void> = Promise.resolve()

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

function isTransactionItem(value: unknown): value is CouponTransactionItem {
  if (typeof value !== 'object' || value === null) return false

  const item = value as Record<string, unknown>
  const hasValidCouponNumbers =
    item.couponNumbers === undefined ||
    (Array.isArray(item.couponNumbers) &&
      item.couponNumbers.length === item.quantity &&
      item.couponNumbers.every(
        (couponNumber) =>
          typeof couponNumber === 'string' && couponNumberPattern.test(couponNumber),
      ))

  return (
    typeof item.couponId === 'string' &&
    typeof item.couponName === 'string' &&
    (typeof item.groupName === 'string' || item.groupName === null) &&
    typeof item.quantity === 'number' &&
    Number.isSafeInteger(item.quantity) &&
    item.quantity > 0 &&
    typeof item.unitPriceRupees === 'number' &&
    Number.isFinite(item.unitPriceRupees) &&
    typeof item.totalRupees === 'number' &&
    Number.isFinite(item.totalRupees) &&
    hasValidCouponNumbers
  )
}

function isStoredTransaction(value: unknown): value is StoredCouponTransaction {
  if (typeof value !== 'object' || value === null) return false

  const transaction = value as Record<string, unknown>
  return (
    typeof transaction.id === 'string' &&
    typeof transaction.receiptNumber === 'string' &&
    typeof transaction.createdAt === 'string' &&
    Array.isArray(transaction.items) &&
    transaction.items.every(isTransactionItem) &&
    typeof transaction.totalAmountRupees === 'number' &&
    Number.isFinite(transaction.totalAmountRupees) &&
    (transaction.paymentMethod === 'cash' || transaction.paymentMethod === 'upi') &&
    (transaction.status === undefined ||
      transaction.status === 'ACTIVE' ||
      transaction.status === 'CANCELLED') &&
    typeof transaction.idempotencyKey === 'string' &&
    typeof transaction.requestFingerprint === 'string'
  )
}

async function readTransactions(): Promise<StoredCouponTransaction[]> {
  let contents: string
  try {
    contents = await readFile(transactionsFilePath, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }

  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed) || !parsed.every(isStoredTransaction)) {
    throw new Error('The local coupon transactions data file has an invalid format.')
  }

  return parsed
}

async function writeTransactions(transactions: StoredCouponTransaction[]): Promise<void> {
  await mkdir(dirname(transactionsFilePath), { recursive: true })
  const temporaryPath = `${transactionsFilePath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(transactions, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  })
  await rename(temporaryPath, transactionsFilePath)
}

function serializeWrite<T>(operation: () => Promise<T>): Promise<T> {
  const result = writeQueue.then(operation, operation)
  writeQueue = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

function toPublicTransaction(
  transaction: StoredCouponTransaction,
): CouponTransaction {
  return {
    id: transaction.id,
    ...(transaction.cancelledAt ? { cancelledAt: transaction.cancelledAt } : {}),
    ...(transaction.cancelledByUserId ? { cancelledByUserId: transaction.cancelledByUserId } : {}),
    ...(transaction.cancellationReason ? { cancellationReason: transaction.cancellationReason } : {}),
    receiptNumber: transaction.receiptNumber,
    createdAt: transaction.createdAt,
    items: transaction.items,
    totalAmountRupees: transaction.totalAmountRupees,
    paymentMethod: transaction.paymentMethod,
    bankId: transaction.bankId ?? null,
    status: transaction.status ?? 'ACTIVE',
    createdByUserId: transaction.createdByUserId,
  }
}

function createRequestFingerprint(input: NewCouponTransaction): string {
  const canonicalInput = {
    paymentMethod: input.paymentMethod,
    // Cash bills keep the original fingerprint shape so older keys still match.
    ...(input.bankId ? { bankId: input.bankId } : {}),
    items: [...input.items].sort((left, right) => left.couponId.localeCompare(right.couponId)),
  }
  return createHash('sha256').update(JSON.stringify(canonicalInput)).digest('hex')
}

export function listCouponTransactions(): Promise<CouponTransaction[]> {
  return readTransactions().then((transactions) =>
    transactions
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map(toPublicTransaction),
  )
}

export function createCouponTransaction(
  input: NewCouponTransaction,
  createdByUserId?: string,
): Promise<{ transaction: CouponTransaction; created: boolean }> {
  return serializeWrite(async () => {
    const transactions = await readTransactions()
    const fingerprint = createRequestFingerprint(input)
    const existing = transactions.find(
      (transaction) => transaction.idempotencyKey === input.idempotencyKey,
    )
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) {
        throw new CouponTransactionConflictError()
      }

      return { transaction: toPublicTransaction(existing), created: false }
    }

    const coupons = await listCoupons()
    if (input.bankId) {
      const bank = await findBank(input.bankId)
      if (!bank || !bank.isActive) {
        throw new CouponTransactionValidationError(
          'The selected bank is not available. Choose an active bank and try again.',
        )
      }
    }
    const couponById = new Map(coupons.map((coupon) => [coupon.id, coupon]))
    let orderTotalPaise = 0
    const itemDrafts = input.items.map(({ couponId, quantity }) => {
      const coupon = couponById.get(couponId)
      if (!coupon || !coupon.isActive) {
        throw new CouponTransactionValidationError(
          'A selected coupon is no longer active. Refresh the coupon list and try again.',
        )
      }

      const unitPricePaise = Math.round(coupon.rateRupees * 100)
      const lineTotalPaise = unitPricePaise * quantity
      if (
        !Number.isSafeInteger(unitPricePaise) ||
        unitPricePaise < 0 ||
        !Number.isSafeInteger(lineTotalPaise) ||
        !Number.isSafeInteger(orderTotalPaise + lineTotalPaise)
      ) {
        throw new CouponTransactionValidationError('The payment total is too large to process.')
      }

      orderTotalPaise += lineTotalPaise
      return {
        couponId: coupon.id,
        couponName: coupon.nameKn,
        groupName: coupon.groupName,
        quantity,
        unitPriceRupees: unitPricePaise / 100,
        totalRupees: lineTotalPaise / 100,
        serialPrefix: coupon.serialPrefix,
      }
    })

    const now = new Date()
    const createdAt = now.toISOString()
    const receiptNumber = await issueReceiptNumber('CP', now)
    const items: CouponTransactionItem[] = await Promise.all(
      itemDrafts.map(async ({ serialPrefix, ...item }) => ({
        ...item,
        couponNumbers: await reserveCouponUnitNumbers(serialPrefix, item.quantity),
      })),
    )

    const transaction: StoredCouponTransaction = {
      id: randomUUID(),
      ...(createdByUserId ? { createdByUserId } : {}),
      idempotencyKey: input.idempotencyKey,
      requestFingerprint: fingerprint,
      receiptNumber,
      createdAt,
      items,
      totalAmountRupees: orderTotalPaise / 100,
      paymentMethod: input.paymentMethod,
      bankId: input.bankId,
      status: 'ACTIVE',
    }
    await writeTransactions([...transactions, transaction])
    return { transaction: toPublicTransaction(transaction), created: true }
  })
}

export function cancelCouponTransaction(transactionId: string): Promise<CouponTransaction> {
  return serializeWrite(async () => {
    const transactions = await readTransactions()
    const index = transactions.findIndex((transaction) => transaction.id === transactionId)
    if (index === -1) throw new CouponTransactionNotFoundError()

    const transaction = transactions[index]
    if (transaction.status === 'CANCELLED') return toPublicTransaction(transaction)

    const cancelledTransaction: StoredCouponTransaction = {
      ...transaction,
      status: 'CANCELLED',
    }
    transactions[index] = cancelledTransaction
    await writeTransactions(transactions)
    return toPublicTransaction(cancelledTransaction)
  })
}
