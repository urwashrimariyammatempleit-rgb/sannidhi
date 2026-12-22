import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createSevedarRepository } from '../src/services/sevedarRepository.js'

test('Sevedars can share a mobile number and are all returned by mobile search', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'sevedar-repository-'))
  const repository = createSevedarRepository(join(directory, 'sevedars.json'))

  try {
    const first = await repository.addSevedar({
      firstName: 'Sushanth',
      lastName: 'Rai',
      primaryMobile: '6363767117',
      address: 'Urwa',
    })
    const second = await repository.addSevedar({
      firstName: 'Sushanth',
      lastName: 'Rai and family',
      primaryMobile: '6363767117',
      address: 'Urwa',
    })

    const matches = await repository.listSevedars('6363767117')
    assert.deepEqual(new Set(matches.map((sevedar) => sevedar.id)), new Set([first.id, second.id]))
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('an existing Sevedar can be updated to a mobile shared by another record', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'sevedar-repository-'))
  const repository = createSevedarRepository(join(directory, 'sevedars.json'))

  try {
    const existing = await repository.addSevedar({
      firstName: 'Sushanth',
      lastName: 'Rai',
      primaryMobile: '6363767117',
      address: 'Urwa',
    })
    const other = await repository.addSevedar({
      firstName: 'Anuradha',
      lastName: 'Rai',
      primaryMobile: '9000000000',
      address: 'Urwa',
    })

    const updated = await repository.updateSevedar(other.id, {
      firstName: 'Anuradha',
      lastName: 'Rai',
      primaryMobile: existing.primaryMobile,
      address: 'Urwa',
    })

    assert.equal(updated.primaryMobile, existing.primaryMobile)
    assert.equal((await repository.listSevedars(existing.primaryMobile)).length, 2)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
