import {
  createHmac,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import type { PoolConnection } from 'mysql2/promise'
import {
  erpModules,
  type ErpModuleKey,
  type NewUser,
  type PermissionInput,
  type PublicUser,
  type SessionUser,
  type StoredUser,
  type UserPermission,
  type UserRole,
  type UserUpdate,
} from '../models/user.js'
import { getMysqlPool, withMysqlTransaction } from '../config/mysql.js'

const sessionLifetimeMs = 12 * 60 * 60 * 1000

type UserRow = RowDataPacket & {
  id: string
  name: string
  mobile: string
  username: string
  password_hash: string
  created_at: Date | string
  updated_at: Date | string
}
type PermissionRow = RowDataPacket & {
  user_id: string
  created_at: Date | string
  updated_at: Date | string
}
type PermissionValueRow = RowDataPacket & {
  user_id: string
  value: string
}

export class UserNotFoundError extends Error {
  constructor() {
    super('The user was not found.')
    this.name = 'UserNotFoundError'
  }
}

export class UserDuplicateUsernameError extends Error {
  constructor() {
    super('This username already exists. Choose a different username.')
    this.name = 'UserDuplicateUsernameError'
  }
}

export class UserProtectedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UserProtectedError'
  }
}

export class AuthSetupClosedError extends Error {
  constructor() {
    super('Initial setup is already complete. Please sign in.')
    this.name = 'AuthSetupClosedError'
  }
}

export class InvalidCredentialsError extends Error {
  constructor() {
    super('Invalid username or password.')
    this.name = 'InvalidCredentialsError'
  }
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

function toIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(`${value.replace(' ', 'T')}Z`)
  if (!Number.isFinite(date.getTime())) throw new Error('The database returned an invalid user date.')
  return date.toISOString()
}

function toStoredUser(row: UserRow): StoredUser {
  return {
    id: row.id,
    name: row.name,
    mobile: row.mobile,
    username: row.username,
    passwordHash: row.password_hash,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

async function readUsers(connection?: PoolConnection): Promise<StoredUser[]> {
  const executor = connection ?? getMysqlPool()
  const [rows] = await executor.execute<UserRow[]>(
    'SELECT id, name, mobile, username, password_hash, created_at, updated_at FROM users',
  )
  return rows.map(toStoredUser)
}

async function readPermissions(connection?: PoolConnection): Promise<UserPermission[]> {
  const executor = connection ?? getMysqlPool()
  const [permissionRows] = await executor.execute<PermissionRow[]>(
    'SELECT user_id, created_at, updated_at FROM user_permissions',
  )
  const [roleRows] = await executor.execute<PermissionValueRow[]>(
    'SELECT user_id, role_key AS value FROM user_permission_roles',
  )
  const [moduleRows] = await executor.execute<PermissionValueRow[]>(
    'SELECT user_id, module_key AS value FROM user_permission_modules',
  )
  const rolesByUser = new Map<string, UserRole[]>()
  const modulesByUser = new Map<string, ErpModuleKey[]>()
  for (const row of roleRows) {
    const values = rolesByUser.get(row.user_id) ?? []
    values.push(row.value as UserRole)
    rolesByUser.set(row.user_id, values)
  }
  for (const row of moduleRows) {
    const values = modulesByUser.get(row.user_id) ?? []
    values.push(row.value as ErpModuleKey)
    modulesByUser.set(row.user_id, values)
  }
  return permissionRows.map((row) => ({
    userId: row.user_id,
    roles: rolesByUser.get(row.user_id) ?? [],
    moduleKeys: modulesByUser.get(row.user_id) ?? [],
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }))
}

function scryptAsync(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolvePromise, reject) => {
    scrypt(password, salt, 64, (error, key) => (error ? reject(error) : resolvePromise(key)))
  })
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await scryptAsync(password, salt)
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, keyHex] = stored.split('$')
  if (scheme !== 'scrypt' || !saltHex || !keyHex) return false
  const expected = Buffer.from(keyHex, 'hex')
  const actual = await scryptAsync(password, Buffer.from(saltHex, 'hex'))
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

function getSecret(): Buffer {
  const secret = process.env.SESSION_SECRET?.trim()
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('SESSION_SECRET must be configured with at least 32 bytes.')
  }
  return Buffer.from(secret, 'utf8')
}

function sign(payload: string): string {
  return createHmac('sha256', getSecret()).update(payload).digest('base64url')
}

async function issueToken(userId: string): Promise<string> {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + sessionLifetimeMs }),
  ).toString('base64url')
  return `${payload}.${sign(payload)}`
}

function readTokenUserId(token: string): string | undefined {
  const [payload, signature] = token.split('.')
  if (!payload || !signature) return undefined
  const expected = Buffer.from(sign(payload))
  const actual = Buffer.from(signature)
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return undefined
  try {
    const parsed: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (typeof parsed !== 'object' || parsed === null) return undefined
    const data = parsed as { uid?: unknown; exp?: unknown }
    if (typeof data.uid !== 'string' || typeof data.exp !== 'number') return undefined
    return data.exp > Date.now() ? data.uid : undefined
  } catch {
    return undefined
  }
}

function toSessionUser(user: StoredUser, permission: UserPermission | undefined): SessionUser {
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    roles: permission?.roles ?? [],
    moduleKeys: permission?.moduleKeys ?? [],
  }
}

function toPublicUser(user: StoredUser, permission: UserPermission | undefined): PublicUser {
  return {
    id: user.id,
    name: user.name,
    mobile: user.mobile,
    username: user.username,
    roles: permission?.roles ?? [],
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  }
}

const sameUsername = (left: string, right: string) => left.toLowerCase() === right.toLowerCase()

export async function needsInitialSetup(): Promise<boolean> {
  const [rows] = await getMysqlPool().execute<Array<RowDataPacket & { user_count: number }>>(
    'SELECT COUNT(*) AS user_count FROM users',
  )
  return Number(rows[0]?.user_count ?? 0) === 0
}

export async function getSessionUserByToken(token: string): Promise<SessionUser | undefined> {
  const userId = readTokenUserId(token)
  if (!userId) return undefined
  const users = await readUsers()
  const user = users.find((candidate) => candidate.id === userId)
  if (!user) return undefined
  const permission = (await readPermissions()).find((candidate) => candidate.userId === userId)
  return toSessionUser(user, permission)
}

export async function login(
  username: string,
  password: string,
): Promise<{ token: string; user: SessionUser }> {
  const user = (await readUsers()).find((candidate) => sameUsername(candidate.username, username))
  const valid = await verifyPassword(password, user?.passwordHash ?? 'scrypt$00$00')
  if (!user || !valid) throw new InvalidCredentialsError()
  const permission = (await readPermissions()).find((candidate) => candidate.userId === user.id)
  return { token: await issueToken(user.id), user: toSessionUser(user, permission) }
}

export async function listUsers(): Promise<PublicUser[]> {
  const [users, permissions] = await Promise.all([readUsers(), readPermissions()])
  return users
    .map((user) => toPublicUser(user, permissions.find((entry) => entry.userId === user.id)))
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
}

function buildUser(input: NewUser, passwordHash: string): StoredUser {
  const now = new Date().toISOString()
  return {
    id: randomUUID(),
    name: input.name,
    mobile: input.mobile,
    username: input.username,
    passwordHash,
    createdAt: now,
    updatedAt: now,
  }
}

export async function createUser(input: NewUser): Promise<PublicUser> {
  const passwordHash = await hashPassword(input.password)
  const user = buildUser(input, passwordHash)
  try {
    await withMysqlTransaction(async (connection) => {
      await connection.execute(
        `INSERT INTO users (id, name, mobile, username, password_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          user.id,
          user.name,
          user.mobile,
          user.username,
          user.passwordHash,
          new Date(user.createdAt),
          new Date(user.updatedAt),
        ],
      )
    })
  } catch (error) {
    if (errorCode(error) === 'ER_DUP_ENTRY') throw new UserDuplicateUsernameError()
    throw error
  }
  return toPublicUser(user, undefined)
}

export async function createInitialAdministrator(
  input: NewUser,
): Promise<{ token: string; user: SessionUser }> {
  const passwordHash = await hashPassword(input.password)
  const user = buildUser(input, passwordHash)
  const now = user.createdAt
  const permission: UserPermission = {
    userId: user.id,
    roles: ['ADMIN'],
    moduleKeys: erpModules.map((module) => module.key),
    createdAt: now,
    updatedAt: now,
  }
  try {
    await withMysqlTransaction(async (connection) => {
      const [existing] = await connection.execute<Array<RowDataPacket & { id: string }>>(
        'SELECT id FROM users FOR UPDATE',
      )
      if (existing.length > 0) throw new AuthSetupClosedError()
      await connection.execute(
        `INSERT INTO users (id, name, mobile, username, password_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          user.id,
          user.name,
          user.mobile,
          user.username,
          user.passwordHash,
          new Date(user.createdAt),
          new Date(user.updatedAt),
        ],
      )
      await writePermission(connection, permission)
    })
  } catch (error) {
    if (errorCode(error) === 'ER_DUP_ENTRY') throw new UserDuplicateUsernameError()
    throw error
  }
  return { token: await issueToken(user.id), user: toSessionUser(user, permission) }
}

export async function updateUser(id: string, update: UserUpdate): Promise<PublicUser> {
  const users = await readUsers()
  const existing = users.find((user) => user.id === id)
  if (!existing) throw new UserNotFoundError()
  const passwordHash = update.password ? await hashPassword(update.password) : existing.passwordHash
  const updated: StoredUser = {
    ...existing,
    name: update.name,
    mobile: update.mobile,
    username: update.username,
    passwordHash,
    updatedAt: new Date().toISOString(),
  }
  try {
    await withMysqlTransaction(async (connection) => {
      const [result] = await connection.execute(
        `UPDATE users SET name = ?, mobile = ?, username = ?, password_hash = ?, updated_at = ?
         WHERE id = ?`,
        [
          updated.name,
          updated.mobile,
          updated.username,
          updated.passwordHash,
          new Date(updated.updatedAt),
          id,
        ],
      )
      if (!('affectedRows' in result) || result.affectedRows !== 1) throw new UserNotFoundError()
    })
  } catch (error) {
    if (errorCode(error) === 'ER_DUP_ENTRY') throw new UserDuplicateUsernameError()
    throw error
  }
  const permission = (await readPermissions()).find((entry) => entry.userId === id)
  return toPublicUser(updated, permission)
}

function isLastAdministrator(permissions: UserPermission[], userId: string): boolean {
  const admins = permissions.filter((entry) => entry.roles.includes('ADMIN'))
  return admins.length === 1 && admins[0].userId === userId
}

export async function deleteUser(id: string, actorId: string): Promise<void> {
  try {
    await withMysqlTransaction(async (connection) => {
      const users = await readUsers(connection)
      if (!users.some((user) => user.id === id)) throw new UserNotFoundError()
      if (id === actorId) throw new UserProtectedError('You cannot delete your own account.')
      const permissions = await readPermissions(connection)
      if (isLastAdministrator(permissions, id)) {
        throw new UserProtectedError('The last Admin account cannot be deleted.')
      }
      await deletePermissionRows(connection, id)
      await connection.execute('DELETE FROM users WHERE id = ?', [id])
    })
  } catch (error) {
    if (errorCode(error) === 'ER_ROW_IS_REFERENCED_2') {
      throw new UserProtectedError('This user has financial or booking history and cannot be deleted.')
    }
    throw error
  }
}

export async function listPermissions(): Promise<Array<UserPermission & { userName: string; username: string }>> {
  const [users, permissions] = await Promise.all([readUsers(), readPermissions()])
  return permissions
    .flatMap((permission) => {
      const user = users.find((candidate) => candidate.id === permission.userId)
      return user ? [{ ...permission, userName: user.name, username: user.username }] : []
    })
    .sort((left, right) => left.userName.localeCompare(right.userName))
}

async function writePermission(connection: PoolConnection, permission: UserPermission): Promise<void> {
  await connection.execute(
    `INSERT INTO user_permissions (user_id, created_at, updated_at) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE updated_at = VALUES(updated_at)`,
    [permission.userId, new Date(permission.createdAt), new Date(permission.updatedAt)],
  )
  await connection.execute('DELETE FROM user_permission_roles WHERE user_id = ?', [permission.userId])
  await connection.execute('DELETE FROM user_permission_modules WHERE user_id = ?', [permission.userId])
  for (const role of permission.roles) {
    await connection.execute(
      'INSERT INTO user_permission_roles (user_id, role_key) VALUES (?, ?)',
      [permission.userId, role],
    )
  }
  for (const moduleKey of permission.moduleKeys) {
    await connection.execute(
      'INSERT INTO user_permission_modules (user_id, module_key) VALUES (?, ?)',
      [permission.userId, moduleKey],
    )
  }
}

async function deletePermissionRows(connection: PoolConnection, userId: string): Promise<void> {
  await connection.execute('DELETE FROM user_permission_roles WHERE user_id = ?', [userId])
  await connection.execute('DELETE FROM user_permission_modules WHERE user_id = ?', [userId])
  await connection.execute('DELETE FROM user_permissions WHERE user_id = ?', [userId])
}

export async function savePermission(input: PermissionInput): Promise<UserPermission> {
  const roles = new Set<string>(['COUNTER_USER', 'ADMIN', 'REPORT_USER'])
  const modules = new Set<string>(erpModules.map((module) => module.key))
  if (
    !Array.isArray(input.roles) ||
    !input.roles.every((role) => roles.has(role)) ||
    !Array.isArray(input.moduleKeys) ||
    !input.moduleKeys.every((moduleKey) => modules.has(moduleKey))
  ) {
    throw new UserProtectedError('The selected user permissions are invalid.')
  }
  return withMysqlTransaction(async (connection) => {
    const users = await readUsers(connection)
    if (!users.some((user) => user.id === input.userId)) throw new UserNotFoundError()
    const permissions = await readPermissions(connection)
    const existing = permissions.find((entry) => entry.userId === input.userId)
    if (
      existing?.roles.includes('ADMIN') &&
      !input.roles.includes('ADMIN') &&
      isLastAdministrator(permissions, input.userId)
    ) {
      throw new UserProtectedError('The last Admin cannot lose the Admin user type.')
    }
    const now = new Date().toISOString()
    const saved: UserPermission = {
      userId: input.userId,
      roles: input.roles,
      moduleKeys: input.moduleKeys,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    await writePermission(connection, saved)
    return saved
  })
}

export async function deletePermission(userId: string): Promise<void> {
  await withMysqlTransaction(async (connection) => {
    const permissions = await readPermissions(connection)
    if (!permissions.some((entry) => entry.userId === userId)) throw new UserNotFoundError()
    if (isLastAdministrator(permissions, userId)) {
      throw new UserProtectedError('The last Admin permission cannot be removed.')
    }
    await deletePermissionRows(connection, userId)
  })
}
