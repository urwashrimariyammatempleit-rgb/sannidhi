import {
  erpModules,
  userRoles,
  type ErpModuleKey,
  type NewUser,
  type PermissionInput,
  type UserRole,
  type UserUpdate,
} from '../models/user.js'

export class UserValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UserValidationError'
  }
}

const userFields = ['name', 'mobile', 'username', 'password']
const permissionFields = ['userId', 'roles', 'moduleKeys']
const usernamePattern = /^[A-Za-z0-9._-]{3,40}$/

function assertObject(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new UserValidationError('A valid request body is required.')
  }
  return value as Record<string, unknown>
}

function assertKnownFields(body: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(body).some((key) => !allowed.includes(key))) {
    throw new UserValidationError('The request contains an unsupported field.')
  }
}

function readName(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new UserValidationError('Name is required.')
  }
  const name = value.trim().replace(/\s+/g, ' ')
  if (name.length > 80) throw new UserValidationError('Name must be 80 characters or fewer.')
  return name
}

function readMobile(value: unknown): string {
  if (value === undefined || value === null || value === '') return ''
  if (typeof value !== 'string') throw new UserValidationError('Mobile Number is invalid.')
  const mobile = value.replace(/\s+/g, '')
  if (!/^[0-9]{10}$/.test(mobile)) {
    throw new UserValidationError('Mobile Number must be exactly 10 digits.')
  }
  return mobile
}

function readUsername(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new UserValidationError('Username is required.')
  }
  const username = value.trim()
  if (!usernamePattern.test(username)) {
    throw new UserValidationError(
      'Username must be 3 to 40 characters: letters, numbers, dot, dash or underscore.',
    )
  }
  return username
}

export function validatePassword(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new UserValidationError('Password is required.')
  }
  if (value.length < 6) throw new UserValidationError('Password must be at least 6 characters.')
  if (value.length > 128) throw new UserValidationError('Password must be 128 characters or fewer.')
  if (!/[0-9]/.test(value)) throw new UserValidationError('Password must contain a number.')
  if (!/[^A-Za-z0-9]/.test(value)) {
    throw new UserValidationError('Password must contain a special character.')
  }
  return value
}

export function parseNewUser(input: unknown): NewUser {
  const body = assertObject(input)
  assertKnownFields(body, userFields)
  return {
    name: readName(body.name),
    mobile: readMobile(body.mobile),
    username: readUsername(body.username),
    password: validatePassword(body.password),
  }
}

export function parseUserUpdate(input: unknown): UserUpdate {
  const body = assertObject(input)
  assertKnownFields(body, userFields)
  const update: UserUpdate = {
    name: readName(body.name),
    mobile: readMobile(body.mobile),
    username: readUsername(body.username),
  }
  // A blank password on edit keeps the existing one.
  if (body.password !== undefined && body.password !== '') {
    update.password = validatePassword(body.password)
  }
  return update
}

export function parsePermissionInput(input: unknown): PermissionInput {
  const body = assertObject(input)
  assertKnownFields(body, permissionFields)
  if (typeof body.userId !== 'string' || body.userId.length === 0) {
    throw new UserValidationError('Select a user.')
  }
  if (!Array.isArray(body.roles) || !Array.isArray(body.moduleKeys)) {
    throw new UserValidationError('Roles and modules must be lists.')
  }
  const roles = [...new Set(body.roles)]
  if (!roles.every((role): role is UserRole => userRoles.includes(role as UserRole))) {
    throw new UserValidationError('A selected user type is not supported.')
  }
  const knownKeys = erpModules.map((module) => module.key as string)
  const moduleKeys = [...new Set(body.moduleKeys)]
  if (!moduleKeys.every((key): key is ErpModuleKey => knownKeys.includes(key as string))) {
    throw new UserValidationError('A selected module is not an active ERP module.')
  }
  if (roles.length === 0) throw new UserValidationError('Select at least one user type.')
  return { userId: body.userId, roles, moduleKeys }
}

export function parseLogin(input: unknown): { username: string; password: string } {
  const body = assertObject(input)
  assertKnownFields(body, ['username', 'password'])
  if (typeof body.username !== 'string' || typeof body.password !== 'string') {
    throw new UserValidationError('Username and password are required.')
  }
  return { username: body.username.trim(), password: body.password }
}
