import { couponFunctionKeys, isValidCouponSerialPrefix } from '../models/coupon.js'
import type {
  CouponFunctionKey,
  CouponGroupUpdate,
  CouponUpdate,
  NewCoupon,
  NewCouponGroup,
} from '../models/coupon.js'

export class CouponValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CouponValidationError'
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new CouponValidationError('A coupon object is required.')
  }

  return value as Record<string, unknown>
}

function readName(value: unknown, label = 'Coupon name'): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 120) {
    throw new CouponValidationError(`${label} must contain 1 to 120 characters.`)
  }

  return value.trim()
}

function readSerialPrefix(value: unknown): string {
  if (typeof value !== 'string') {
    throw new CouponValidationError('Coupon serial prefix must look like C1 or C8.')
  }
  const normalized = value.trim().toUpperCase()
  if (!isValidCouponSerialPrefix(normalized)) {
    throw new CouponValidationError('Coupon serial prefix must look like C1 or C8.')
  }
  return normalized
}

function readGroupId(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 120) {
    throw new CouponValidationError('Select a coupon group.')
  }

  return value.trim()
}

function readRate(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new CouponValidationError('Coupon rate must be a non-negative number of rupees.')
  }

  return value
}

function readActive(value: unknown): boolean {
  if (typeof value !== 'boolean') {
    throw new CouponValidationError('Coupon active status must be true or false.')
  }

  return value
}

function readDeityId(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 120) {
    throw new CouponValidationError('Select a deity.')
  }

  return value.trim()
}

function readFunctionKey(value: unknown): CouponFunctionKey | null {
  if (value === null || value === undefined || value === '') return null
  if (!couponFunctionKeys.includes(value as CouponFunctionKey)) {
    throw new CouponValidationError('Function key must be between F1 and F12.')
  }

  return value as CouponFunctionKey
}

function readBhatSevaPayment(value: unknown): number {
  if (value === undefined || value === null) return 0
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new CouponValidationError(
      'Bhat Seva payment must be a non-negative number of rupees.',
    )
  }

  return value
}

export function parseNewCoupon(value: unknown): NewCoupon {
  const input = asRecord(value)
  const allowedFields = new Set([
    'serialPrefix',
    'nameKn',
    'deityId',
    'functionKey',
    'bhatSevaPaymentRupees',
    'rateRupees',
    'isActive',
  ])
  if (Object.keys(input).some((key) => !allowedFields.has(key))) {
    throw new CouponValidationError('Coupon contains an unsupported field.')
  }

  return {
    serialPrefix: readSerialPrefix(input.serialPrefix),
    nameKn: readName(input.nameKn),
    deityId: readDeityId(input.deityId),
    functionKey: readFunctionKey(input.functionKey),
    bhatSevaPaymentRupees: readBhatSevaPayment(input.bhatSevaPaymentRupees),
    rateRupees: readRate(input.rateRupees),
    isActive: readActive(input.isActive),
  }
}

export function parseCouponUpdate(value: unknown): CouponUpdate {
  const input = asRecord(value)
  const allowedFields = new Set([
    'serialPrefix',
    'nameKn',
    'groupId',
    'deityId',
    'functionKey',
    'bhatSevaPaymentRupees',
    'rateRupees',
    'isActive',
  ])
  if (Object.keys(input).length === 0 || Object.keys(input).some((key) => !allowedFields.has(key))) {
    throw new CouponValidationError('Provide at least one valid coupon field to update.')
  }

  const update: CouponUpdate = {}
  if (Object.prototype.hasOwnProperty.call(input, 'serialPrefix')) {
    update.serialPrefix = readSerialPrefix(input.serialPrefix)
  }
  if (Object.prototype.hasOwnProperty.call(input, 'nameKn')) {
    update.nameKn = readName(input.nameKn)
  }
  if (Object.prototype.hasOwnProperty.call(input, 'groupId')) {
    update.groupId = readGroupId(input.groupId)
  }
  if (Object.prototype.hasOwnProperty.call(input, 'deityId')) {
    update.deityId = readDeityId(input.deityId)
  }
  if (Object.prototype.hasOwnProperty.call(input, 'functionKey')) {
    update.functionKey = readFunctionKey(input.functionKey)
  }
  if (Object.prototype.hasOwnProperty.call(input, 'bhatSevaPaymentRupees')) {
    update.bhatSevaPaymentRupees = readBhatSevaPayment(input.bhatSevaPaymentRupees)
  }
  if (Object.prototype.hasOwnProperty.call(input, 'rateRupees')) {
    update.rateRupees = readRate(input.rateRupees)
  }
  if (Object.prototype.hasOwnProperty.call(input, 'isActive')) {
    update.isActive = readActive(input.isActive)
  }

  return update
}

export function parseNewCouponGroup(value: unknown): NewCouponGroup {
  const input = asRecord(value)
  if (Object.keys(input).some((key) => key !== 'name')) {
    throw new CouponValidationError('Coupon group contains an unsupported field.')
  }

  return { name: readName(input.name, 'Coupon group name') }
}

export function parseCouponGroupUpdate(value: unknown): CouponGroupUpdate {
  const input = asRecord(value)
  if (Object.keys(input).length !== 1 || Object.keys(input)[0] !== 'name') {
    throw new CouponValidationError('Provide a valid coupon group name.')
  }

  return { name: readName(input.name, 'Coupon group name') }
}
