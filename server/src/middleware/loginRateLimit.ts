import { isIP } from 'node:net'
import type { NextFunction, Request, Response } from 'express'

type AttemptWindow = {
  count: number
  expiresAt: number
}

const windowMs = 60_000
const maximumAttempts = 10
const maximumTrackedClients = 10_000

export function loginClientKey(
  remoteAddress: string | undefined,
  forwardedIp: string | undefined,
  expressIp: string | undefined,
): string {
  const isLoopbackProxy =
    remoteAddress === '127.0.0.1' ||
    remoteAddress === '::1' ||
    remoteAddress === '::ffff:127.0.0.1'
  const forwardedCandidate = isLoopbackProxy ? forwardedIp?.trim() : undefined
  if (forwardedCandidate && isIP(forwardedCandidate)) return forwardedCandidate
  const candidate = expressIp?.trim()
  return candidate && isIP(candidate) ? candidate : 'unknown'
}

export function createLoginRateLimiter(
  now: () => number = Date.now,
  limit = maximumAttempts,
  duration = windowMs,
) {
  const attempts = new Map<string, AttemptWindow>()

  return (request: Request, response: Response, next: NextFunction) => {
    const key = loginClientKey(
      request.socket.remoteAddress,
      request.get('cf-connecting-ip'),
      request.ip,
    )
    const currentTime = now()
    for (const [client, window] of attempts) {
      if (window.expiresAt <= currentTime) attempts.delete(client)
    }
    let window = attempts.get(key)
    if (!window || window.expiresAt <= currentTime) {
      if (attempts.size >= maximumTrackedClients) {
        response.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)))
        response.status(429).json({ error: 'Too many login attempts. Please wait before trying again.' })
        return
      }
      window = { count: 0, expiresAt: currentTime + duration }
      attempts.set(key, window)
    }
    if (window.count >= limit) {
      response.setHeader('Retry-After', String(Math.ceil((window.expiresAt - currentTime) / 1000)))
      response.status(429).json({ error: 'Too many login attempts. Please wait before trying again.' })
      return
    }
    window.count += 1
    next()
  }
}

export const loginRateLimiter = createLoginRateLimiter()
