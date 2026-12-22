import { randomUUID } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Bank, BankUpdate, NewBank } from '../models/bank.js'
import { readJsonArray, writeJsonArray } from './salesStorage.js'

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const banksFilePath = resolve(repositoryDirectory, '../../data/banks.json')
const couponTransactionsFilePath = resolve(repositoryDirectory, '../../data/coupon-transactions.json')
const bookingFilePaths = [
  'nitya-seva-bookings.json',
  'shashwatha-seva-bookings.json',
  'donation-transactions.json',
  'miscellaneous-receipts.json',
  'sales-transactions.json',
].map((fileName) => resolve(repositoryDirectory, '../../data', fileName))

let writeQueue: Promise<void> = Promise.resolve()

export class BankNotFoundError extends Error {
  constructor() {
    super('The bank was not found.')
    this.name = 'BankNotFoundError'
  }
}

export class BankDuplicateError extends Error {
  constructor() {
    super('A bank with this account number and IFSC code already exists.')
    this.name = 'BankDuplicateError'
  }
}

export class BankDefaultInactiveError extends Error {
  constructor() {
    super('Only an active bank can be the default coupon bank.')
    this.name = 'BankDefaultInactiveError'
  }
}

export class BankInUseError extends Error {
  constructor() {
    super('This bank is used in transactions and cannot be removed. Mark it inactive instead.')
    this.name = 'BankInUseError'
  }
}

function serializeWrite<T>(operation: () => Promise<T>): Promise<T> {
  const result = writeQueue.then(operation, operation)
  writeQueue = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

function isBank(value: unknown): value is Bank {
  if (typeof value !== 'object' || value === null) return false
  const bank = value as Record<string, unknown>
  return (
    typeof bank.id === 'string' &&
    typeof bank.bankName === 'string' &&
    typeof bank.branch === 'string' &&
    typeof bank.accountNumber === 'string' &&
    typeof bank.ifscCode === 'string' &&
    typeof bank.isActive === 'boolean' &&
    typeof bank.createdAt === 'string' &&
    typeof bank.updatedAt === 'string'
  )
}

function readBanks(): Promise<Bank[]> {
  return readJsonArray(banksFilePath, isBank, 'banks')
}

function isDuplicate(banks: Bank[], candidate: Pick<Bank, 'accountNumber' | 'ifscCode'>, ignoreId?: string) {
  return banks.some(
    (bank) =>
      bank.id !== ignoreId &&
      bank.accountNumber === candidate.accountNumber &&
      bank.ifscCode === candidate.ifscCode,
  )
}

export async function listBanks(activeOnly = false): Promise<Bank[]> {
  const banks = await readBanks()
  return banks
    .filter((bank) => !activeOnly || bank.isActive)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
}

export async function findBank(id: string): Promise<Bank | undefined> {
  return (await readBanks()).find((bank) => bank.id === id)
}

export function createBank(input: NewBank): Promise<Bank> {
  return serializeWrite(async () => {
    const banks = await readBanks()
    if (isDuplicate(banks, input)) throw new BankDuplicateError()

    const now = new Date().toISOString()
    const bank: Bank = { id: randomUUID(), ...input, createdAt: now, updatedAt: now }
    bank.isDefaultCouponBank = input.isDefaultCouponBank === true
    if (bank.isDefaultCouponBank && !bank.isActive) throw new BankDefaultInactiveError()
    const others = bank.isDefaultCouponBank
      ? banks.map((other) => ({ ...other, isDefaultCouponBank: false }))
      : banks
    await writeJsonArray(banksFilePath, [...others, bank])
    return bank
  })
}

export function updateBank(id: string, update: BankUpdate): Promise<Bank> {
  return serializeWrite(async () => {
    const banks = await readBanks()
    const index = banks.findIndex((bank) => bank.id === id)
    if (index === -1) throw new BankNotFoundError()

    const updated: Bank = { ...banks[index], ...update, updatedAt: new Date().toISOString() }
    if (isDuplicate(banks, updated, id)) throw new BankDuplicateError()

    // An inactive bank can never stay the default.
    if (update.isActive === false) updated.isDefaultCouponBank = false
    if (update.isDefaultCouponBank === true && !updated.isActive) {
      throw new BankDefaultInactiveError()
    }

    const next = banks.map((bank, bankIndex) =>
      bankIndex === index
        ? updated
        : update.isDefaultCouponBank === true && bank.isDefaultCouponBank
          ? { ...bank, isDefaultCouponBank: false, updatedAt: updated.updatedAt }
          : bank,
    )
    await writeJsonArray(banksFilePath, next)
    return updated
  })
}

export function deleteBank(id: string): Promise<void> {
  return serializeWrite(async () => {
    const banks = await readBanks()
    if (!banks.some((bank) => bank.id === id)) throw new BankNotFoundError()

    const transactions = await readJsonArray(
      couponTransactionsFilePath,
      (value): value is { bankId?: unknown } => typeof value === 'object' && value !== null,
      'coupon transactions',
    )
    if (transactions.some((transaction) => transaction.bankId === id)) throw new BankInUseError()

    // Bookings keep the bank on their payment record; sales keep it on the transaction.
    for (const filePath of bookingFilePaths) {
      const records = await readJsonArray(
        filePath,
        (value): value is { bankId?: unknown; payment?: { bankId?: unknown } } =>
          typeof value === 'object' && value !== null,
        'transactions',
      )
      if (records.some((record) => record.bankId === id || record.payment?.bankId === id)) {
        throw new BankInUseError()
      }
    }

    await writeJsonArray(
      banksFilePath,
      banks.filter((bank) => bank.id !== id),
    )
  })
}
