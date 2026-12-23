import assert from 'node:assert/strict'
import test from 'node:test'
import type { Request, Response } from 'express'
import { parsePagination, respondWithPagination } from '../src/utils/pagination.js'

function query(values: Record<string, string>): Request['query'] {
  return values as Request['query']
}

test('pagination validates bounded page sizes and safely computes offsets', () => {
  assert.deepEqual(parsePagination(query({ page: '3', pageSize: '25' })), {
    page: 3,
    pageSize: 25,
    offset: 50,
  })
  assert.deepEqual(parsePagination(query({ page: '2' })), {
    page: 2,
    pageSize: 50,
    offset: 50,
  })
  assert.equal(parsePagination(query({ page: '0' })), null)
  assert.equal(parsePagination(query({ pageSize: '101' })), null)
  assert.equal(parsePagination(query({ page: '1.5' })), null)
  assert.equal(parsePagination(query({ page: '9007199254740991', pageSize: '100' })), null)
  assert.equal(parsePagination(query({ page: '20002', pageSize: '50' })), null)
  assert.equal(parsePagination(query({})), undefined)
})

test('pagination returns a bounded page with the full count without mutating source records', () => {
  const entries = [{ amount: 10 }, { amount: 20 }, { amount: 30 }, { amount: 40 }]
  const originalEntries = structuredClone(entries)
  let payload: Record<string, unknown> | undefined
  const response = {
    json(value: Record<string, unknown>) {
      payload = value
      return this
    },
  } as Response

  respondWithPagination(response, 'records', entries, {
    page: 2,
    pageSize: 2,
    offset: 2,
  })

  assert.deepEqual(payload, {
    records: [{ amount: 30 }, { amount: 40 }],
    pagination: { page: 2, pageSize: 2, totalCount: 4, totalPages: 2 },
  })
  assert.deepEqual(entries, originalEntries)
})
