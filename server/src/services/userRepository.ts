import {
  createHmac,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  erpModules,
  type NewUser,
  type PermissionInput,
  type PublicUser,
  type SessionUser,
  type StoredUser,
  type UserPermission,
  type UserUpdate,
} from '../models/user.js'
import { serializeMasterWrite } from './masterWriteQueue.js'
import { readJsonArray, writeJsonArray } from './salesStorage.js'

const directory = dirname(fileURLToPath(import.meta.url))
const dataDirectory = resolve(directory, '../../data')
const usersFilePath = resolve(dataDirectory, 'users.json')
const permissionsFilePath = resolve(dataDirectory, 'user-permissions.json')
const secretFilePath = resolve(dataDirectory, 'auth-secret.key')
const sessionLifetimeMs = 12 * 60 * 60 * 1000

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

function isStoredUser(value: unknown): value is StoredUser {
  if (typeof value !== 'object' || value === null) return false
  const user = value as Record<string, unknown>
  return (
    typeof user.id === 'string' &&
    typeof user.name === 'string' &&
    typeof user.mobile === 'string' &&
    typeof user.username === 'string' &&
    typeof user.passwordHash === 'string'
  )
}

function isPermission(value: unknown): value is UserPermission {
  if (typeof value !== 'object' || value === null) return false
  const permission = value as Record<string, unknown>
  return (
    typeof permission.userId === 'string' &&
    Array.isArray(permission.roles) &&
    Array.isArray(permission.moduleKeys)
  )
}

const readUsers = () => readJsonArray(usersFilePath, isStoredUser, 'users')
const readPermissions = () => readJsonArray(permissionsFilePath, isPermission, 'user permissions')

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

let cachedSecret: Buffer | undefined

async function getSecret(): Promise<Buffer> {
  if (cachedSecret) return cachedSecret
  try {
    cachedSecret = Buffer.from((await readFile(secretFilePath, 'utf8')).trim(), 'hex')
  } catch {
    cachedSecret = undefined
  }
  if (!cachedSecret || cachedSecret.length < 32) {
    cachedSecret = randomBytes(48)
    await mkdir(dataDirectory, { recursive: true })
    await writeFile(secretFilePath, cachedSecret.toString('hex'), { encoding: 'utf8', mode: 0o600 })
  }
  return cachedSecret
}

function sign(payload: string, secret: Buffer): string {
  return createHmac('sha256', secret).update(payload).digest('base64url')
}

async function issueToken(userId: string): Promise<string> {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + sessionLifetimeMs }),
  ).toString('base64url')
  return `${payload}.${sign(payload, await getSecret())}`
}

async function readTokenUserId(token: string): Promise<string | undefined> {
  const [payload, signature] = token.split('.')
  if (!payload || !signature) return undefined
  const expected = Buffer.from(sign(payload, await getSecret()))
  const actual = Buffer.from(signature)
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return undefined
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: unknown
      exp?: unknown
    }
    if (typeof parsed.uid !== 'string' || typeof parsed.exp !== 'number') return undefined
    return parsed.exp > Date.now() ? parsed.uid : undefined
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
  return (await readUsers()).length === 0
}

export async function getSessionUserByToken(token: string): Promise<SessionUser | undefined> {
  const userId = await readTokenUserId(token)
  if (!userId) return undefined
  const user = (await readUsers()).find((candidate) => candidate.id === userId)
  if (!user) return undefined
  const permission = (await readPermissions()).find((candidate) => candidate.userId === userId)
  return toSessionUser(user, permission)
}

export async function login(
  username: string,
  password: string,
): Promise<{ token: string; user: SessionUser }> {
  const user = (await readUsers()).find((candidate) => sameUsername(candidate.username, username))
  // Hash even for unknown usernames so response time does not reveal valid usernames.
  const valid = await verifyPassword(
    password,
    user?.passwordHash ?? 'scrypt$00$00',
  )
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

export function createUser(input: NewUser): Promise<PublicUser> {
  return serializeMasterWrite(async () => {
    const users = await readUsers()
    if (users.some((user) => sameUsername(user.username, input.username))) {
      throw new UserDuplicateUsernameError()
    }
    const user = buildUser(input, await hashPassword(input.password))
    await writeJsonArray(usersFilePath, [...users, user])
    return toPublicUser(user, undefined)
  })
}

// Creates the first administrator, only while no users exist.
export function createInitialAdministrator(
  input: NewUser,
): Promise<{ token: string; user: SessionUser }> {
  return serializeMasterWrite(async () => {
    const users = await readUsers()
    if (users.length > 0) throw new AuthSetupClosedError()
    const user = buildUser(input, await hashPassword(input.password))
    const now = user.createdAt
    const permission: UserPermission = {
      userId: user.id,
      roles: ['ADMIN'],
      moduleKeys: erpModules.map((module) => module.key),
      createdAt: now,
      updatedAt: now,
    }
    await writeJsonArray(usersFilePath, [user])
    await writeJsonArray(permissionsFilePath, [permission])
    return { token: await issueToken(user.id), user: toSessionUser(user, permission) }
  })
}

export function updateUser(id: string, update: UserUpdate): Promise<PublicUser> {
  return serializeMasterWrite(async () => {
    const users = await readUsers()
    const index = users.findIndex((user) => user.id === id)
    if (index === -1) throw new UserNotFoundError()
    if (users.some((user) => user.id !== id && sameUsername(user.username, update.username))) {
      throw new UserDuplicateUsernameError()
    }
    const updated: StoredUser = {
      ...users[index],
      name: update.name,
      mobile: update.mobile,
      username: update.username,
      passwordHash: update.password
        ? await hashPassword(update.password)
        : users[index].passwordHash,
      updatedAt: new Date().toISOString(),
    }
    users[index] = updated
    await writeJsonArray(usersFilePath, users)
    const permission = (await readPermissions()).find((entry) => entry.userId === id)
    return toPublicUser(updated, permission)
  })
}

function isLastAdministrator(permissions: UserPermission[], userId: string): boolean {
  const admins = permissions.filter((entry) => entry.roles.includes('ADMIN'))
  return admins.length === 1 && admins[0].userId === userId
}

export function deleteUser(id: string, actorId: string): Promise<void> {
  return serializeMasterWrite(async () => {
    const users = await readUsers()
    if (!users.some((user) => user.id === id)) throw new UserNotFoundError()
    if (id === actorId) throw new UserProtectedError('You cannot delete your own account.')
    const permissions = await readPermissions()
    if (isLastAdministrator(permissions, id)) {
      throw new UserProtectedError('The last Admin account cannot be deleted.')
    }
    await writeJsonArray(
      usersFilePath,
      users.filter((user) => user.id !== id),
    )
    await writeJsonArray(
      permissionsFilePath,
      permissions.filter((entry) => entry.userId !== id),
    )
  })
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

export function savePermission(input: PermissionInput): Promise<UserPermission> {
  return serializeMasterWrite(async () => {
    const users = await readUsers()
    if (!users.some((user) => user.id === input.userId)) throw new UserNotFoundError()
    const permissions = await readPermissions()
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
    await writeJsonArray(permissionsFilePath, [
      ...permissions.filter((entry) => entry.userId !== input.userId),
      saved,
    ])
    return saved
  })
}

export function deletePermission(userId: string): Promise<void> {
  return serializeMasterWrite(async () => {
    const permissions = await readPermissions()
    if (!permissions.some((entry) => entry.userId === userId)) throw new UserNotFoundError()
    if (isLastAdministrator(permissions, userId)) {
      throw new UserProtectedError('The last Admin permission cannot be removed.')
    }
    await writeJsonArray(
      permissionsFilePath,
      permissions.filter((entry) => entry.userId !== userId),
    )
  })
}
