import { randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { PoolConnection } from 'mysql2/promise'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'
import { couponFunctionKeys, isValidCouponSerialPrefix } from '../models/coupon.js'
import type {
  Coupon,
  CouponFunctionKey,
  CouponGroup,
  CouponGroupUpdate,
  CouponUpdate,
  NewCoupon,
  NewCouponGroup,
} from '../models/coupon.js'
import { CouponValidationError } from '../validators/couponValidator.js'

type CouponRow = RowDataPacket & {
  id: string
  serial_prefix: string
  name_kn: string
  group_id: string | null
  group_name: string | null
  deity_id: string | null
  deity_name: string | null
  function_key: string | null
  bhat_seva_payment: string | number
  rate: string | number
  is_active: number | boolean
  created_at: Date | string
  updated_at: Date | string
}
type CouponGroupRow = RowDataPacket & {
  id: string
  name: string
  created_at: Date | string
  updated_at: Date | string
}

export class CouponNotFoundError extends Error {
  constructor() {
    super('Coupon not found.')
    this.name = 'CouponNotFoundError'
  }
}

export class CouponDeityNotFoundError extends Error {
  constructor() {
    super('Selected deity was not found in Deity Master.')
    this.name = 'CouponDeityNotFoundError'
  }
}

export class CouponFunctionKeyConflictError extends Error {
  constructor(functionKey: string) {
    super(`Function key ${functionKey} is already assigned to another coupon.`)
    this.name = 'CouponFunctionKeyConflictError'
  }
}

export class CouponDuplicateNameError extends Error {
  constructor() {
    super('A coupon with this name already exists.')
    this.name = 'CouponDuplicateNameError'
  }
}

export class CouponSerialPrefixConflictError extends Error {
  constructor(prefix: string) {
    super(`Coupon serial prefix ${prefix} is already assigned to another coupon.`)
    this.name = 'CouponSerialPrefixConflictError'
  }
}

export class CouponInUseError extends Error {
  constructor() {
    super('This coupon has billing transactions and cannot be deleted. Deactivate it instead.')
    this.name = 'CouponInUseError'
  }
}

export class CouponGroupNotFoundError extends Error {
  constructor() {
    super('Coupon group not found.')
    this.name = 'CouponGroupNotFoundError'
  }
}

export class CouponGroupInUseError extends Error {
  constructor() {
    super('This group is assigned to coupons. Reassign those coupons before deleting it.')
    this.name = 'CouponGroupInUseError'
  }
}

export class CouponGroupDuplicateNameError extends Error {
  constructor() {
    super('A coupon group with this name already exists.')
    this.name = 'CouponGroupDuplicateNameError'
  }
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

function toIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid coupon date.')
  return date.toISOString()
}

function toCoupon(row: CouponRow): Coupon {
  const deityName = row.deity_name
  return {
    id: row.id,
    serialPrefix: row.serial_prefix,
    nameKn: row.name_kn,
    groupId: row.group_id,
    groupName: row.group_name ?? deityName,
    deityId: row.deity_id,
    deityName,
    functionKey: row.function_key as CouponFunctionKey | null,
    bhatSevaPaymentRupees: Number(row.bhat_seva_payment),
    rateRupees: Number(row.rate),
    isActive: Boolean(row.is_active),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

function toCouponGroup(row: CouponGroupRow): CouponGroup {
  return {
    id: row.id,
    name: row.name,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

async function readCoupons(executor: PoolConnection | ReturnType<typeof getMysqlPool>): Promise<Coupon[]> {
  const [rows] = await executor.execute<CouponRow[]>(
    `SELECT c.id, c.serial_prefix, c.name_kn, c.group_id, g.name AS group_name,
       c.deity_id, d.name AS deity_name, c.function_key, c.bhat_seva_payment,
       c.rate, c.is_active, c.created_at, c.updated_at
     FROM coupons c
     LEFT JOIN coupon_groups g ON g.id = c.group_id
     LEFT JOIN deities d ON d.id = c.deity_id
     ORDER BY CAST(SUBSTRING(c.serial_prefix, 2) AS UNSIGNED), c.serial_prefix`,
  )
  return rows.map(toCoupon)
}

async function readCouponGroups(
  executor: PoolConnection | ReturnType<typeof getMysqlPool>,
): Promise<CouponGroup[]> {
  const [rows] = await executor.execute<CouponGroupRow[]>(
    'SELECT id, name, created_at, updated_at FROM coupon_groups',
  )
  return rows.map(toCouponGroup)
}

function nameKey(name: string): string {
  return name.trim().normalize('NFC').toLocaleLowerCase('en-US')
}

function assertUniqueName(coupons: Coupon[], name: string, selfId?: string): void {
  const normalized = nameKey(name)
  if (coupons.some((coupon) => coupon.id !== selfId && nameKey(coupon.nameKn) === normalized)) {
    throw new CouponDuplicateNameError()
  }
}

function assertUniqueFunctionKey(
  coupons: Coupon[],
  key: string | null,
  selfId?: string,
): void {
  if (key && coupons.some((coupon) => coupon.id !== selfId && coupon.functionKey === key)) {
    throw new CouponFunctionKeyConflictError(key)
  }
}

function assertUniqueSerialPrefix(coupons: Coupon[], prefix: string, selfId?: string): void {
  if (coupons.some((coupon) => coupon.id !== selfId && coupon.serialPrefix.toUpperCase() === prefix.toUpperCase())) {
    throw new CouponSerialPrefixConflictError(prefix)
  }
}

function assertValidInput(input: NewCoupon): void {
  if (!isValidCouponSerialPrefix(input.serialPrefix.trim().toUpperCase())) {
    throw new CouponValidationError('Coupon serial prefix must look like C1 or C8.')
  }
  if (typeof input.nameKn !== 'string' || !input.nameKn.trim() || input.nameKn.length > 120) {
    throw new CouponValidationError('Coupon name must contain 1 to 120 characters.')
  }
  if (typeof input.deityId !== 'string' || !input.deityId.trim()) {
    throw new CouponValidationError('Select a deity.')
  }
  if (input.functionKey !== null && !couponFunctionKeys.includes(input.functionKey)) {
    throw new CouponValidationError('Function key must be between F1 and F12.')
  }
  if (!Number.isFinite(input.bhatSevaPaymentRupees) || input.bhatSevaPaymentRupees < 0) {
    throw new CouponValidationError('Bhat Seva payment must be a non-negative number of rupees.')
  }
  if (!Number.isFinite(input.rateRupees) || input.rateRupees < 0 || typeof input.isActive !== 'boolean') {
    throw new CouponValidationError('Coupon rate or active status is invalid.')
  }
}

async function lockCouponRows(connection: PoolConnection): Promise<void> {
  await connection.execute('SELECT id FROM coupons FOR UPDATE')
}

export async function listCoupons(): Promise<Coupon[]> {
  return readCoupons(getMysqlPool())
}

export async function listCouponGroups(): Promise<CouponGroup[]> {
  return (await readCouponGroups(getMysqlPool())).sort((left, right) => left.name.localeCompare(right.name))
}

export async function addCoupon(input: NewCoupon): Promise<Coupon> {
  assertValidInput(input)
  const prefix = input.serialPrefix.trim().toUpperCase()
  return withMysqlTransaction(async (connection) => {
    await lockCouponRows(connection)
    const coupons = await readCoupons(connection)
    const [deities] = await connection.execute<Array<RowDataPacket & { id: string }>>(
      'SELECT id FROM deities WHERE id = ?',
      [input.deityId],
    )
    if (!deities[0]) throw new CouponDeityNotFoundError()
    assertUniqueName(coupons, input.nameKn)
    assertUniqueFunctionKey(coupons, input.functionKey)
    assertUniqueSerialPrefix(coupons, prefix)
    const now = new Date()
    const coupon: Coupon = {
      id: randomUUID(),
      serialPrefix: prefix,
      nameKn: input.nameKn.trim().normalize('NFC'),
      groupId: null,
      groupName: null,
      deityId: input.deityId,
      deityName: null,
      functionKey: input.functionKey,
      bhatSevaPaymentRupees: Math.round(input.bhatSevaPaymentRupees * 100) / 100,
      rateRupees: Math.round(input.rateRupees * 100) / 100,
      isActive: input.isActive,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }
    try {
      await connection.execute(
        `INSERT INTO coupons
         (id, serial_prefix, name_kn, group_id, group_name_snapshot, deity_id,
          deity_name_snapshot, function_key, bhat_seva_payment, rate, is_active, created_at, updated_at)
         VALUES (?, ?, ?, NULL, NULL, ?, NULL, ?, ?, ?, ?, ?, ?)`,
        [
          coupon.id,
          coupon.serialPrefix,
          coupon.nameKn,
          coupon.deityId,
          coupon.functionKey,
          coupon.bhatSevaPaymentRupees.toFixed(2),
          coupon.rateRupees.toFixed(2),
          coupon.isActive,
          now,
          now,
        ],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') {
        const latest = await readCoupons(connection)
        assertUniqueSerialPrefix(latest, prefix)
        assertUniqueFunctionKey(latest, input.functionKey)
      }
      if (errorCode(error) === 'ER_NO_REFERENCED_ROW_2') throw new CouponDeityNotFoundError()
      throw error
    }
    return (await readCoupons(connection)).find((record) => record.id === coupon.id) ?? coupon
  })
}

export async function editCoupon(id: string, update: CouponUpdate): Promise<Coupon> {
  return withMysqlTransaction(async (connection) => {
    await lockCouponRows(connection)
    const coupons = await readCoupons(connection)
    const existing = coupons.find((coupon) => coupon.id === id)
    if (!existing) throw new CouponNotFoundError()
    const groups = await readCouponGroups(connection)
    const updated: Coupon = {
      ...existing,
      ...update,
      serialPrefix: update.serialPrefix?.trim().toUpperCase() ?? existing.serialPrefix,
      nameKn: update.nameKn?.trim().normalize('NFC') ?? existing.nameKn,
      groupId: update.groupId ?? existing.groupId,
      groupName: existing.groupName,
      updatedAt: new Date().toISOString(),
    }
    if (updated.groupId && !groups.some((group) => group.id === updated.groupId)) {
      throw new CouponGroupNotFoundError()
    }
    if (update.deityId !== undefined) {
      const [deities] = await connection.execute<Array<RowDataPacket & { id: string }>>(
        'SELECT id FROM deities WHERE id = ?',
        [update.deityId],
      )
      if (!deities[0]) throw new CouponDeityNotFoundError()
    }
    if (update.nameKn !== undefined) assertUniqueName(coupons, updated.nameKn, id)
    if (update.serialPrefix !== undefined) assertUniqueSerialPrefix(coupons, updated.serialPrefix, id)
    if (update.functionKey !== undefined) assertUniqueFunctionKey(coupons, updated.functionKey, id)
    const groupName = groups.find((group) => group.id === updated.groupId)?.name ?? null
    const now = new Date(updated.updatedAt)
    try {
      await connection.execute(
        `UPDATE coupons SET serial_prefix = ?, name_kn = ?, group_id = ?,
         group_name_snapshot = ?, deity_id = ?, deity_name_snapshot = ?, function_key = ?,
         bhat_seva_payment = ?, rate = ?, is_active = ?, updated_at = ? WHERE id = ?`,
        [
          updated.serialPrefix,
          updated.nameKn,
          updated.groupId,
          groupName,
          updated.deityId,
          updated.deityName,
          updated.functionKey,
          updated.bhatSevaPaymentRupees.toFixed(2),
          updated.rateRupees.toFixed(2),
          updated.isActive,
          now,
          id,
        ],
      )
    } catch (error) {
      if (errorCode(error) === 'ER_DUP_ENTRY') {
        const latest = await readCoupons(connection)
        assertUniqueSerialPrefix(latest, updated.serialPrefix, id)
        assertUniqueFunctionKey(latest, updated.functionKey, id)
      }
      if (errorCode(error) === 'ER_NO_REFERENCED_ROW_2') {
        if (updated.deityId && !coupons.some((coupon) => coupon.deityId === updated.deityId)) {
          throw new CouponDeityNotFoundError()
        }
        throw new CouponGroupNotFoundError()
      }
      throw error
    }
    return (await readCoupons(connection)).find((record) => record.id === id) ?? updated
  })
}

export async function removeCoupon(id: string): Promise<void> {
  try {
    await withMysqlTransaction(async (connection) => {
      const [result] = await connection.execute('DELETE FROM coupons WHERE id = ?', [id])
      if (!('affectedRows' in result) || result.affectedRows !== 1) throw new CouponNotFoundError()
    })
  } catch (error) {
    if (errorCode(error) === 'ER_ROW_IS_REFERENCED_2') throw new CouponInUseError()
    throw error
  }
}

export async function addCouponGroup(input: NewCouponGroup): Promise<CouponGroup> {
  const name = input.name.trim().normalize('NFC')
  if (!name || name.length > 120) {
    throw new CouponValidationError('Coupon group name must contain 1 to 120 characters.')
  }
  const now = new Date()
  const group: CouponGroup = {
    id: randomUUID(),
    name,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  }
  try {
    await withMysqlTransaction(async (connection) => {
      await connection.execute(
        'INSERT INTO coupon_groups (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
        [group.id, group.name, now, now],
      )
    })
  } catch (error) {
    if (errorCode(error) === 'ER_DUP_ENTRY') throw new CouponGroupDuplicateNameError()
    throw error
  }
  return group
}

export async function editCouponGroup(id: string, update: CouponGroupUpdate): Promise<CouponGroup> {
  const name = update.name?.trim().normalize('NFC')
  if (!name || name.length > 120) {
    throw new CouponValidationError('Coupon group name must contain 1 to 120 characters.')
  }
  const updatedAt = new Date()
  try {
    await withMysqlTransaction(async (connection) => {
      const [result] = await connection.execute(
        'UPDATE coupon_groups SET name = ?, updated_at = ? WHERE id = ?',
        [name, updatedAt, id],
      )
      if (!('affectedRows' in result) || result.affectedRows !== 1) throw new CouponGroupNotFoundError()
      await connection.execute(
        'UPDATE coupons SET group_name_snapshot = ?, updated_at = ? WHERE group_id = ?',
        [name, updatedAt, id],
      )
    })
  } catch (error) {
    if (errorCode(error) === 'ER_DUP_ENTRY') throw new CouponGroupDuplicateNameError()
    throw error
  }
  const group = (await readCouponGroups(getMysqlPool())).find((record) => record.id === id)
  if (!group) throw new CouponGroupNotFoundError()
  return group
}

export async function removeCouponGroup(id: string): Promise<void> {
  try {
    await withMysqlTransaction(async (connection) => {
      const [result] = await connection.execute('DELETE FROM coupon_groups WHERE id = ?', [id])
      if (!('affectedRows' in result) || result.affectedRows !== 1) throw new CouponGroupNotFoundError()
    })
  } catch (error) {
    if (errorCode(error) === 'ER_ROW_IS_REFERENCED_2') throw new CouponGroupInUseError()
    throw error
  }
}
