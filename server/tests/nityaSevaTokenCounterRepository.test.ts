import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createNityaSevaTokenCounterStore } from '../src/services/nityaSevaTokenCounterRepository.js'

test('Nitya Seva counters are independent, atomic, resettable, and persistent', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'nitya-seva-token-counters-'))
  const filePath = join(directory, 'counters.json')

  try {
    const store = createNityaSevaTokenCounterStore(filePath)
    const reservations = await Promise.all([
      ...Array.from({ length: 10 }, async () => ({
        sevaId: 'nitya-seva-11',
        tokenNumbers: await store.reserve(['nitya-seva-11']),
      })),
      ...Array.from({ length: 5 }, async () => ({
        sevaId: 'nitya-seva-18',
        tokenNumbers: await store.reserve(['nitya-seva-18']),
      })),
    ])
    const tokensForSeva11 = reservations
      .filter((reservation) => reservation.sevaId === 'nitya-seva-11')
      .map((reservation) => reservation.tokenNumbers[0])
      .sort((left, right) => left - right)
    const tokensForSeva18 = reservations
      .filter((reservation) => reservation.sevaId === 'nitya-seva-18')
      .map((reservation) => reservation.tokenNumbers[0])
      .sort((left, right) => left - right)
    assert.deepEqual(tokensForSeva11, Array.from({ length: 10 }, (_, index) => index + 1))
    assert.deepEqual(tokensForSeva18, Array.from({ length: 5 }, (_, index) => index + 1))

    const oldReceiptTokens = [...tokensForSeva11]
    await store.reset('nitya-seva-11')
    assert.deepEqual(oldReceiptTokens, Array.from({ length: 10 }, (_, index) => index + 1))
    assert.deepEqual(await store.reserve(['nitya-seva-11']), [1])
    assert.deepEqual(await store.reserve(['nitya-seva-18']), [6])

    const restartedStore = createNityaSevaTokenCounterStore(filePath)
    assert.deepEqual(await restartedStore.reserve(['nitya-seva-11']), [2])
    assert.deepEqual(await restartedStore.reserve(['nitya-seva-18']), [7])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
