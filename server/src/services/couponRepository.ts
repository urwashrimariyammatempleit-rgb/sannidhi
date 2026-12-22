import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { listDeities } from './deityRepository.js'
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

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const couponsFilePath = resolve(repositoryDirectory, '../../data/coupons.json')
const couponGroupsFilePath = resolve(repositoryDirectory, '../../data/coupon-groups.json')

let writeQueue: Promise<void> = Promise.resolve()

type StoredCoupon = Omit<Coupon, 'groupName' | 'deityName'>
type LegacyStoredCoupon = Omit<
  StoredCoupon,
  'serialPrefix' | 'groupId' | 'deityId' | 'functionKey' | 'bhatSevaPaymentRupees'
> &
  Partial<
    Pick<StoredCoupon, 'serialPrefix' | 'groupId' | 'deityId' | 'functionKey' | 'bhatSevaPaymentRupees'>
  >
const couponTransactionsFilePath = resolve(
  repositoryDirectory,
  '../../data/coupon-transactions.json',
)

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

function isCoupon(value: unknown): value is LegacyStoredCoupon {
  if (typeof value !== 'object' || value === null) return false

  const coupon = value as Record<string, unknown>
  return (
    typeof coupon.id === 'string' &&
    (coupon.serialPrefix === undefined ||
      (typeof coupon.serialPrefix === 'string' &&
        isValidCouponSerialPrefix(coupon.serialPrefix.trim().toUpperCase()))) &&
    typeof coupon.nameKn === 'string' &&
    (coupon.groupId === undefined || coupon.groupId === null || typeof coupon.groupId === 'string') &&
    (coupon.deityId === undefined ||
      coupon.deityId === null ||
      typeof coupon.deityId === 'string') &&
    (coupon.functionKey === undefined ||
      coupon.functionKey === null ||
      couponFunctionKeys.includes(coupon.functionKey as CouponFunctionKey)) &&
    (coupon.bhatSevaPaymentRupees === undefined ||
      (typeof coupon.bhatSevaPaymentRupees === 'number' &&
        Number.isFinite(coupon.bhatSevaPaymentRupees) &&
        coupon.bhatSevaPaymentRupees >= 0)) &&
    typeof coupon.rateRupees === 'number' &&
    Number.isFinite(coupon.rateRupees) &&
    typeof coupon.isActive === 'boolean' &&
    typeof coupon.createdAt === 'string' &&
    typeof coupon.updatedAt === 'string'
  )
}

async function readCouponsFromFile(): Promise<StoredCoupon[]> {
  let contents: string
  try {
    contents = await readFile(couponsFilePath, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }

  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed) || !parsed.every(isCoupon)) {
    throw new Error('The local coupons data file has an invalid format.')
  }

  const usedPrefixes = new Set(
    parsed
      .map((coupon) => coupon.serialPrefix?.trim().toUpperCase())
      .filter((prefix): prefix is string => Boolean(prefix)),
  )
  let nextPrefixNumber = 1
  let needsPrefixMigration = false
  const coupons: StoredCoupon[] = parsed.map((coupon) => {
    let serialPrefix = coupon.serialPrefix?.trim().toUpperCase()
    if (!serialPrefix) {
      while (usedPrefixes.has(`C${nextPrefixNumber}`)) nextPrefixNumber += 1
      serialPrefix = `C${nextPrefixNumber}`
      usedPrefixes.add(serialPrefix)
      nextPrefixNumber += 1
      needsPrefixMigration = true
    }
    return {
      ...coupon,
      serialPrefix,
      groupId: coupon.groupId ?? null,
      deityId: coupon.deityId ?? null,
      functionKey: coupon.functionKey ?? null,
      bhatSevaPaymentRupees: coupon.bhatSevaPaymentRupees ?? 0,
    }
  })
  const assignedPrefixes = new Set<string>()
  for (const coupon of coupons) {
    if (assignedPrefixes.has(coupon.serialPrefix)) {
      throw new Error(`The local coupons data file contains duplicate serial prefix ${coupon.serialPrefix}.`)
    }
    assignedPrefixes.add(coupon.serialPrefix)
  }
  if (needsPrefixMigration) await writeCouponsToFile(coupons)
  return coupons
}

function isCouponGroup(value: unknown): value is CouponGroup {
  if (typeof value !== 'object' || value === null) return false

  const group = value as Record<string, unknown>
  return (
    typeof group.id === 'string' &&
    typeof group.name === 'string' &&
    typeof group.createdAt === 'string' &&
    typeof group.updatedAt === 'string'
  )
}

async function readCouponGroupsFromFile(): Promise<CouponGroup[]> {
  let contents: string
  try {
    contents = await readFile(couponGroupsFilePath, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }

  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed) || !parsed.every(isCouponGroup)) {
    throw new Error('The local coupon groups data file has an invalid format.')
  }

  return parsed
}

async function writeJsonFile(filePath: string, value: unknown): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  })
  await rename(temporaryPath, filePath)
}

async function writeCouponsToFile(coupons: StoredCoupon[]): Promise<void> {
  await writeJsonFile(couponsFilePath, coupons)
}

async function writeCouponGroupsToFile(groups: CouponGroup[]): Promise<void> {
  await writeJsonFile(couponGroupsFilePath, groups)
}

function serializeWrite<T>(operation: () => Promise<T>): Promise<T> {
  const result = writeQueue.then(operation, operation)
  writeQueue = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

function withNames(
  coupon: StoredCoupon,
  groups: CouponGroup[],
  deities: Array<{ id: string; name: string }>,
): Coupon {
  const deityName = deities.find((deity) => deity.id === coupon.deityId)?.name ?? null
  return {
    ...coupon,
    deityName,
    // Billing and receipts show groupName; fall back to the deity for new coupons.
    groupName: groups.find((group) => group.id === coupon.groupId)?.name ?? deityName,
  }
}

function assertUniqueFunctionKey(coupons: StoredCoupon[], key: string | null, selfId?: string) {
  if (key && coupons.some((item) => item.id !== selfId && item.functionKey === key)) {
    throw new CouponFunctionKeyConflictError(key)
  }
}

function assertUniqueName(coupons: StoredCoupon[], name: string, selfId?: string) {
  const normalized = name.trim().toLocaleLowerCase()
  if (
    coupons.some(
      (item) => item.id !== selfId && item.nameKn.trim().toLocaleLowerCase() === normalized,
    )
  ) {
    throw new CouponDuplicateNameError()
  }
}

function assertUniqueSerialPrefix(coupons: StoredCoupon[], prefix: string, selfId?: string) {
  if (
    coupons.some(
      (coupon) =>
        coupon.id !== selfId &&
        coupon.serialPrefix.toUpperCase() === prefix.toUpperCase(),
    )
  ) {
    throw new CouponSerialPrefixConflictError(prefix)
  }
}

export function listCoupons(): Promise<Coupon[]> {
  return serializeWrite(async () => {
    const [coupons, groups, deities] = await Promise.all([
      readCouponsFromFile(),
      readCouponGroupsFromFile(),
      listDeities(),
    ])
    return coupons.map((coupon) => withNames(coupon, groups, deities))
  })
}

export function listCouponGroups(): Promise<CouponGroup[]> {
  return readCouponGroupsFromFile()
}

export function addCoupon(input: NewCoupon): Promise<Coupon> {
  return serializeWrite(async () => {
    const coupons = await readCouponsFromFile()
    const deities = await listDeities()
    if (!deities.some((deity) => deity.id === input.deityId)) {
      throw new CouponDeityNotFoundError()
    }
    assertUniqueName(coupons, input.nameKn)
    assertUniqueFunctionKey(coupons, input.functionKey)
    assertUniqueSerialPrefix(coupons, input.serialPrefix)

    const now = new Date().toISOString()
    const coupon: StoredCoupon = {
      id: randomUUID(),
      ...input,
      groupId: null,
      createdAt: now,
      updatedAt: now,
    }

    await writeCouponsToFile([...coupons, coupon])
    return withNames(coupon, [], deities)
  })
}

export function editCoupon(id: string, update: CouponUpdate): Promise<Coupon> {
  return serializeWrite(async () => {
    const coupons = await readCouponsFromFile()
    const groups = await readCouponGroupsFromFile()
    const deities = await listDeities()
    const index = coupons.findIndex((coupon) => coupon.id === id)
    if (index === -1) throw new CouponNotFoundError()

    const updatedCoupon: StoredCoupon = {
      ...coupons[index],
      ...update,
      updatedAt: new Date().toISOString(),
    }
    if (updatedCoupon.groupId && !groups.some((group) => group.id === updatedCoupon.groupId)) {
      throw new CouponGroupNotFoundError()
    }
    if (update.deityId !== undefined && !deities.some((deity) => deity.id === update.deityId)) {
      throw new CouponDeityNotFoundError()
    }
    if (update.nameKn !== undefined) assertUniqueName(coupons, updatedCoupon.nameKn, id)
    if (update.serialPrefix !== undefined) {
      assertUniqueSerialPrefix(coupons, updatedCoupon.serialPrefix, id)
    }
    if (update.functionKey !== undefined) {
      assertUniqueFunctionKey(coupons, updatedCoupon.functionKey, id)
    }

    coupons[index] = updatedCoupon
    await writeCouponsToFile(coupons)
    return withNames(updatedCoupon, groups, deities)
  })
}

async function couponHasTransactions(couponId: string): Promise<boolean> {
  let contents: string
  try {
    contents = await readFile(couponTransactionsFilePath, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false
    throw error
  }

  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed)) return false
  return parsed.some(
    (transaction: { items?: Array<{ couponId?: string }> }) =>
      Array.isArray(transaction?.items) &&
      transaction.items.some((item) => item?.couponId === couponId),
  )
}

export function removeCoupon(id: string): Promise<void> {
  return serializeWrite(async () => {
    const coupons = await readCouponsFromFile()
    const index = coupons.findIndex((coupon) => coupon.id === id)
    if (index === -1) throw new CouponNotFoundError()
    if (await couponHasTransactions(id)) throw new CouponInUseError()

    coupons.splice(index, 1)
    await writeCouponsToFile(coupons)
  })
}

export function addCouponGroup(input: NewCouponGroup): Promise<CouponGroup> {
  return serializeWrite(async () => {
    const groups = await readCouponGroupsFromFile()
    const now = new Date().toISOString()
    const group: CouponGroup = {
      id: randomUUID(),
      ...input,
      createdAt: now,
      updatedAt: now,
    }
    await writeCouponGroupsToFile([...groups, group])
    return group
  })
}

export function editCouponGroup(id: string, update: CouponGroupUpdate): Promise<CouponGroup> {
  return serializeWrite(async () => {
    const groups = await readCouponGroupsFromFile()
    const index = groups.findIndex((group) => group.id === id)
    if (index === -1) throw new CouponGroupNotFoundError()

    const updatedGroup = {
      ...groups[index],
      ...update,
      updatedAt: new Date().toISOString(),
    }
    groups[index] = updatedGroup
    await writeCouponGroupsToFile(groups)
    return updatedGroup
  })
}

export function removeCouponGroup(id: string): Promise<void> {
  return serializeWrite(async () => {
    const [groups, coupons] = await Promise.all([
      readCouponGroupsFromFile(),
      readCouponsFromFile(),
    ])
    const groupIndex = groups.findIndex((group) => group.id === id)
    if (groupIndex === -1) throw new CouponGroupNotFoundError()
    if (coupons.some((coupon) => coupon.groupId === id)) {
      throw new CouponGroupInUseError()
    }

    groups.splice(groupIndex, 1)
    await writeCouponGroupsToFile(groups)
  })
}
