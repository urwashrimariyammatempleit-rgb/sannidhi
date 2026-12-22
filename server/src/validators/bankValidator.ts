import type { BankUpdate, NewBank } from '../models/bank.js'

export class BankValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BankValidationError'
  }
}

const allowedFields = ['bankName', 'branch', 'accountNumber', 'ifscCode', 'isActive', 'isDefaultCouponBank']
const ifscPattern = /^[A-Z]{4}0[A-Z0-9]{6}$/
const accountNumberPattern = /^[0-9]{6,24}$/

function readText(value: unknown, label: string, maxLength: number): string {
  if (typeof value !== 'string') throw new BankValidationError(`${label} is required.`)
  const text = value.trim().replace(/\s+/g, ' ')
  if (text.length === 0) throw new BankValidationError(`${label} is required.`)
  if (text.length > maxLength) {
    throw new BankValidationError(`${label} must be ${maxLength} characters or fewer.`)
  }
  return text
}

function readAccountNumber(value: unknown): string {
  if (typeof value !== 'string') throw new BankValidationError('Account Number is required.')
  const accountNumber = value.replace(/\s+/g, '')
  if (accountNumber.length === 0) throw new BankValidationError('Account Number is required.')
  if (!accountNumberPattern.test(accountNumber)) {
    throw new BankValidationError('Account Number must contain 6 to 24 digits.')
  }
  return accountNumber
}

function readIfsc(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new BankValidationError('IFSC Code is required.')
  }
  const ifsc = value.trim().toUpperCase()
  if (!ifscPattern.test(ifsc)) {
    throw new BankValidationError(
      'IFSC Code must be 11 characters: 4 letters, 0, then 6 letters or digits.',
    )
  }
  return ifsc
}

function readActive(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new BankValidationError('Status must be true or false.')
  return value
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new BankValidationError('Bank details are required.')
  }
  const input = value as Record<string, unknown>
  if (Object.keys(input).some((key) => !allowedFields.includes(key))) {
    throw new BankValidationError('Bank details contain an unsupported field.')
  }
  return input
}

export function parseNewBank(value: unknown): NewBank {
  const input = asRecord(value)
  return {
    bankName: readText(input.bankName, 'Bank Name', 120),
    branch: readText(input.branch, 'Branch', 120),
    accountNumber: readAccountNumber(input.accountNumber),
    ifscCode: readIfsc(input.ifscCode),
    isActive: input.isActive === undefined ? true : readActive(input.isActive),
    isDefaultCouponBank:
      input.isDefaultCouponBank === undefined ? false : readActive(input.isDefaultCouponBank),
  }
}

export function parseBankUpdate(value: unknown): BankUpdate {
  const input = asRecord(value)
  const update: BankUpdate = {}
  if (input.bankName !== undefined) update.bankName = readText(input.bankName, 'Bank Name', 120)
  if (input.branch !== undefined) update.branch = readText(input.branch, 'Branch', 120)
  if (input.accountNumber !== undefined) update.accountNumber = readAccountNumber(input.accountNumber)
  if (input.ifscCode !== undefined) update.ifscCode = readIfsc(input.ifscCode)
  if (input.isActive !== undefined) update.isActive = readActive(input.isActive)
  if (input.isDefaultCouponBank !== undefined) {
    update.isDefaultCouponBank = readActive(input.isDefaultCouponBank)
  }
  if (Object.keys(update).length === 0) {
    throw new BankValidationError('Provide at least one bank field to update.')
  }
  return update
}
