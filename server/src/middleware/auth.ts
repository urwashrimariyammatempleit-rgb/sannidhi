import type { NextFunction, Request, Response } from 'express'
import type { ErpModuleKey, SessionUser } from '../models/user.js'
import { getSessionUserByToken } from '../services/userRepository.js'

type AccessRule = {
  // Modules allowed to read; 'any' means every signed-in user.
  read: ErpModuleKey[] | 'any'
  write: ErpModuleKey[]
}

const bookingModules: ErpModuleKey[] = [
  'nitya-seva',
  'shashwat-seva',
  'donation',
  'miscellaneous-receipts',
  'coupons',
]

// Keyed by the first path segment after /api.
const accessRules: Record<string, AccessRule> = {
  'nitya-seva-bookings': { read: ['nitya-seva', 'reports'], write: ['nitya-seva'] },
  'shashwatha-seva-bookings': { read: ['shashwat-seva', 'reports'], write: ['shashwat-seva'] },
  'donation-bookings': { read: ['donation', 'reports'], write: ['donation'] },
  'miscellaneous-receipts': {
    read: ['miscellaneous-receipts', 'reports'],
    write: ['miscellaneous-receipts'],
  },
  'coupon-transactions': { read: ['coupons', 'reports'], write: ['coupons'] },
  dashboard: { read: 'any', write: [] },
  'hall-settings': { read: ['settings', 'hall-booking'], write: ['settings'] },
  'hall-bookings': { read: ['hall-booking', 'reports'], write: ['hall-booking'] },
  'receipt-cancellations': { read: ['reports'], write: ['reports', 'nitya-seva', 'shashwat-seva', 'donation', 'miscellaneous-receipts', 'coupons', 'hall-booking'] },
  'sales-transactions': { read: ['coupons', 'reports'], write: ['coupons'] },
  coupons: { read: 'any', write: ['settings', 'coupons'] },
  'coupon-groups': { read: 'any', write: ['settings', 'coupons'] },
  'sales-items': { read: 'any', write: ['settings', 'coupons'] },
  deities: { read: 'any', write: ['settings'] },
  'nitya-sevas': { read: 'any', write: ['settings'] },
  'shashwatha-sevas': { read: 'any', write: ['settings'] },
  'donation-types': { read: 'any', write: ['settings'] },
  'miscellaneous-receipt-items': { read: 'any', write: ['settings'] },
  banks: { read: 'any', write: ['settings'] },
  sevedars: { read: 'any', write: ['settings', ...bookingModules] },
}

// Both middlewares are mounted at /api, so paths are relative to it.
const publicPaths = new Set(['/auth/status', '/auth/setup', '/auth/login'])

export function getSessionUser(response: Response): SessionUser {
  return response.locals.sessionUser as SessionUser
}

export async function authenticate(request: Request, response: Response, next: NextFunction) {
  if (request.method === 'OPTIONS' || publicPaths.has(request.path)) {
    next()
    return
  }
  const header = request.headers.authorization
  const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : ''
  const user = token ? await getSessionUserByToken(token) : undefined
  if (!user) {
    response.status(401).json({ error: 'Please sign in to continue.' })
    return
  }
  response.locals.sessionUser = user
  next()
}

export function authorizeModules(request: Request, response: Response, next: NextFunction) {
  const segment = request.path.split('/')[1] ?? ''
  const rule = accessRules[segment]
  if (!rule) {
    next()
    return
  }
  const user = getSessionUser(response)
  const isRead = request.method === 'GET' || request.method === 'HEAD'
  const allowed = isRead ? rule.read : rule.write
  const permitted = allowed === 'any' || allowed.some((key) => user.moduleKeys.includes(key))
  if (!permitted) {
    response.status(403).json({ error: 'You do not have permission to use this module.' })
    return
  }
  next()
}

function hasAdminSettingsAccess(response: Response): boolean {
  const user = getSessionUser(response)
  return user.roles.includes('ADMIN') && user.moduleKeys.includes('settings')
}

export function requireAdmin(_request: Request, response: Response, next: NextFunction) {
  if (!hasAdminSettingsAccess(response)) {
    response.status(403).json({ error: 'Only an Admin with Settings access can manage users.' })
    return
  }
  next()
}

export function requireAdminFor(action: string) {
  return (_request: Request, response: Response, next: NextFunction) => {
    if (!hasAdminSettingsAccess(response)) {
      response.status(403).json({
        error: `Only an Admin with Settings access can ${action}.`,
      })
      return
    }
    next()
  }
}
