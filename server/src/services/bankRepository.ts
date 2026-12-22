import { randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { PoolConnection } from 'mysql2/promise'
import type { Bank, BankUpdate, NewBank } from '../models/bank.js'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'
import { decryptSensitiveField, encryptSensitiveField } from '../utils/sensitiveData.js'

type BankRow = RowDataPacket & {
  id: string
  bank_name: string
  branch: string
  account_ciphertext: Buffer
  account_nonce: Buffer
  account_auth_tag: Buffer
  account_key_version: string
  ifsc_code: string
  is_active: number | boolean
  is_default_coupon_bank: number | boolean
  created_at: Date | string
  updated_at: Date | string
}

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

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

function toIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid bank date.')
  return date.toISOString()
}

function toBank(row: BankRow): Bank {
  return {
    id: row.id,
    bankName: row.bank_name,
    branch: row.branch,
    accountNumber: decryptSensitiveField({
      ciphertext: row.account_ciphertext,
      nonce: row.account_nonce,
      authTag: row.account_auth_tag,
      keyVersion: row.account_key_version,
    }),
    ifscCode: row.ifsc_code,
    isActive: Boolean(row.is_active),
    isDefaultCouponBank: Boolean(row.is_default_coupon_bank),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

async function readBanks(connection?: PoolConnection): Promise<Bank[]> {
  const executor = connection ?? getMysqlPool()
  const [rows] = await executor.execute<BankRow[]>(
    `SELECT id, bank_name, branch, account_ciphertext, account_nonce, account_auth_tag,
       account_key_version, ifsc_code, is_active, is_default_coupon_bank, created_at, updated_at
     FROM banks`,
  )
  return rows.map(toBank)
}

function isDuplicate(
  banks: Bank[],
  candidate: Pick<Bank, 'accountNumber' | 'ifscCode'>,
  ignoreId?: string,
): boolean {
  return banks.some(
    (bank) =>
      bank.id !== ignoreId &&
      bank.accountNumber === candidate.accountNumber &&
      bank.ifscCode === candidate.ifscCode,
  )
}

function encryptedAccount(value: string) {
  return encryptSensitiveField(value)
}

export async function listBanks(activeOnly = false): Promise<Bank[]> {
  return (await readBanks())
    .filter((bank) => !activeOnly || bank.isActive)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
}

export async function findBank(id: string): Promise<Bank | undefined> {
  return (await readBanks()).find((bank) => bank.id === id)
}

export function createBank(input: NewBank): Promise<Bank> {
  return withMysqlTransaction(async (connection) => {
    const banks = await readBanks(connection)
    if (isDuplicate(banks, input)) throw new BankDuplicateError()

    const now = new Date()
    const bank: Bank = {
      id: randomUUID(),
      ...input,
      isDefaultCouponBank: input.isDefaultCouponBank === true,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }
    if (bank.isDefaultCouponBank && !bank.isActive) throw new BankDefaultInactiveError()

    if (bank.isDefaultCouponBank) {
      await connection.execute(
        'UPDATE banks SET is_default_coupon_bank = FALSE, updated_at = ? WHERE is_default_coupon_bank = TRUE',
        [now],
      )
    }
    const encrypted = encryptedAccount(bank.accountNumber)
    await connection.execute(
      `INSERT INTO banks
       (id, bank_name, branch, account_ciphertext, account_nonce, account_auth_tag,
        account_key_version, ifsc_code, is_active, is_default_coupon_bank, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        bank.id,
        bank.bankName,
        bank.branch,
        encrypted.ciphertext,
        encrypted.nonce,
        encrypted.authTag,
        encrypted.keyVersion,
        bank.ifscCode,
        bank.isActive,
        bank.isDefaultCouponBank === true,
        now,
        now,
      ],
    )
    return bank
  })
}

export function updateBank(id: string, update: BankUpdate): Promise<Bank> {
  return withMysqlTransaction(async (connection) => {
    const banks = await readBanks(connection)
    const existing = banks.find((bank) => bank.id === id)
    if (!existing) throw new BankNotFoundError()

    const updated: Bank = { ...existing, ...update, updatedAt: new Date().toISOString() }
    if (isDuplicate(banks, updated, id)) throw new BankDuplicateError()
    if (update.isActive === false) updated.isDefaultCouponBank = false
    if (update.isDefaultCouponBank === true && !updated.isActive) {
      throw new BankDefaultInactiveError()
    }

    const updatedAt = new Date(updated.updatedAt)
    if (update.isDefaultCouponBank === true) {
      await connection.execute(
        'UPDATE banks SET is_default_coupon_bank = FALSE, updated_at = ? WHERE is_default_coupon_bank = TRUE AND id <> ?',
        [updatedAt, id],
      )
    }
    const encrypted = encryptedAccount(updated.accountNumber)
    await connection.execute(
      `UPDATE banks SET bank_name = ?, branch = ?, account_ciphertext = ?, account_nonce = ?,
       account_auth_tag = ?, account_key_version = ?, ifsc_code = ?, is_active = ?,
       is_default_coupon_bank = ?, updated_at = ? WHERE id = ?`,
      [
        updated.bankName,
        updated.branch,
        encrypted.ciphertext,
        encrypted.nonce,
        encrypted.authTag,
        encrypted.keyVersion,
        updated.ifscCode,
        updated.isActive,
        updated.isDefaultCouponBank === true,
        updatedAt,
        id,
      ],
    )
    return updated
  })
}

export function deleteBank(id: string): Promise<void> {
  return withMysqlTransaction(async (connection) => {
    const [result] = await connection.execute('DELETE FROM banks WHERE id = ?', [id])
    if (!('affectedRows' in result) || result.affectedRows !== 1) {
      throw new BankNotFoundError()
    }
  }).catch((error: unknown) => {
    if (errorCode(error) === 'ER_ROW_IS_REFERENCED_2') throw new BankInUseError()
    throw error
  })
}
