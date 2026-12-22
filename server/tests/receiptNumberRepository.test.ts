import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createReceiptNumberStore } from '../src/services/receiptNumberRepository.js'

test('receipt numbers are fiscal-year scoped, per-series, and persistent', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'temple-receipt-sequences-'))
  const filePath = join(directory, 'sequences.json')

  try {
    const store = createReceiptNumberStore(filePath)
    assert.equal(
      await store.issueReceiptNumber('CP', new Date('2026-12-18T12:00:00.000Z')),
      'CP26/27-000001',
    )
    assert.equal(
      await store.issueReceiptNumber('DO', new Date('2026-12-18T12:00:00.000Z')),
      'DO26/27-001',
    )
    assert.equal(
      await store.issueReceiptNumber('CP', new Date('2027-03-31T18:29:59.000Z')),
      'CP26/27-000002',
    )
    assert.equal(
      await store.issueReceiptNumber('CP', new Date('2027-03-31T18:30:00.000Z')),
      'CP27/28-000001',
    )

    const restartedStore = createReceiptNumberStore(filePath)
    assert.equal(
      await restartedStore.issueReceiptNumber('CP', new Date('2027-03-31T18:30:01.000Z')),
      'CP27/28-000002',
    )
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('coupon unit numbers are unique per coupon prefix and concurrent reservation', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'temple-coupon-sequences-'))
  const filePath = join(directory, 'sequences.json')

  try {
    const store = createReceiptNumberStore(filePath)
    const reservations = await Promise.all(
      Array.from({ length: 10 }, () => store.reserveCouponUnitNumbers('C8', 2)),
    )
    const numbers = reservations.flat().sort()
    assert.deepEqual(numbers, Array.from({ length: 20 }, (_, index) =>
      `C8-${String(index + 1).padStart(6, '0')}`,
    ))
    assert.deepEqual(await store.reserveCouponUnitNumbers('C2', 2), [
      'C2-000001',
      'C2-000002',
    ])
    assert.deepEqual(await store.reserveCouponUnitNumbers('C8', 1), ['C8-000021'])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
