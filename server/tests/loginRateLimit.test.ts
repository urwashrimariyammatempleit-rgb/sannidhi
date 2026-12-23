import assert from 'node:assert/strict'
import test from 'node:test'
import type { NextFunction, Request, Response } from 'express'
import { createLoginRateLimiter, loginClientKey } from '../src/middleware/loginRateLimit.js'

test('Cloudflare client IP is used only when the direct peer is loopback', () => {
  assert.equal(loginClientKey('127.0.0.1', '203.0.113.8', '127.0.0.1'), '203.0.113.8')
  assert.equal(loginClientKey('::ffff:127.0.0.1', 'invalid', '127.0.0.1'), '127.0.0.1')
  assert.equal(loginClientKey('203.0.113.9', '203.0.113.8', '203.0.113.9'), '203.0.113.9')
})

test('login attempts are limited per client IP and expire after the window', () => {
  let now = 1_000
  const middleware = createLoginRateLimiter(() => now, 2, 60_000)
  const outcomes: Array<{ status?: number; body?: unknown; retryAfter?: string; passed: boolean }> = []

  function invoke(clientIp: string) {
    const request = {
      socket: { remoteAddress: '127.0.0.1' },
      get: () => clientIp,
      ip: '127.0.0.1',
    } as Request
    const outcome: { status?: number; body?: unknown; retryAfter?: string; passed: boolean } = {
      passed: false,
    }
    const response = {
      setHeader: (_name: string, value: string) => {
        outcome.retryAfter = value
      },
      status: (status: number) => {
        outcome.status = status
        return response
      },
      json: (body: unknown) => {
        outcome.body = body
        return response
      },
    } as Response
    const next: NextFunction = () => {
      outcome.passed = true
    }
    middleware(request, response, next)
    outcomes.push(outcome)
  }

  invoke('203.0.113.1')
  invoke('203.0.113.1')
  invoke('203.0.113.1')
  invoke('203.0.113.2')
  assert.deepEqual(outcomes.map(({ passed, status }) => [passed, status]), [
    [true, undefined],
    [true, undefined],
    [false, 429],
    [true, undefined],
  ])
  assert.equal(outcomes[2].retryAfter, '60')

  now += 60_001
  invoke('203.0.113.1')
  assert.equal(outcomes[4].passed, true)
})
