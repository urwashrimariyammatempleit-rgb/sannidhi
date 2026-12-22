import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, test } from 'node:test'
import { closeMysqlPool } from '../src/config/mysql.js'
import {
  addSevedar,
  deleteSevedar,
  listSevedars,
  updateSevedar,
} from '../src/services/sevedarRepository.js'

const enabled = process.env.RUN_MYSQL_TESTS === 'true'
if (
  enabled &&
  (!['127.0.0.1', 'localhost', '::1'].includes(process.env.DB_HOST?.toLowerCase() ?? '') ||
    !process.env.DB_NAME?.toLowerCase().includes('test'))
) {
  throw new Error('MySQL Sevedar tests require a local test database.')
}

test('Sevedars can share a mobile number and are all returned by mobile search', { skip: !enabled }, async () => {
  const mobile = `${Math.floor(1000000000 + Math.random() * 9000000000)}`
  const created: string[] = []
  try {
    const first = await addSevedar({
      firstName: 'Test',
      lastName: 'Member One',
      primaryMobile: mobile,
      address: 'Test address',
    })
    created.push(first.id)
    const second = await addSevedar({
      firstName: 'Test',
      lastName: 'Member Two',
      primaryMobile: mobile,
      address: 'Test address',
    })
    created.push(second.id)

    const matches = await listSevedars(mobile)
    assert.deepEqual(new Set(matches.map((sevedar) => sevedar.id)), new Set(created))
  } finally {
    for (const id of created) await deleteSevedar(id)
  }
})

test('an existing Sevedar can be updated to a mobile shared by another record', { skip: !enabled }, async () => {
  const mobile = `${Math.floor(1000000000 + Math.random() * 9000000000)}`
  const created: string[] = []
  try {
    const existing = await addSevedar({
      firstName: 'Test',
      lastName: 'Member One',
      primaryMobile: mobile,
      address: 'Test address',
    })
    created.push(existing.id)
    const other = await addSevedar({
      firstName: 'Test',
      lastName: 'Member Two',
      primaryMobile: `${Math.floor(1000000000 + Math.random() * 9000000000)}`,
      address: 'Test address',
    })
    created.push(other.id)

    const updated = await updateSevedar(other.id, {
      firstName: other.firstName,
      lastName: other.lastName,
      primaryMobile: existing.primaryMobile,
      address: other.address,
    })

    assert.equal(updated.primaryMobile, existing.primaryMobile)
    assert.equal((await listSevedars(existing.primaryMobile)).length, 2)
  } finally {
    for (const id of created) await deleteSevedar(id)
  }
})

after(async () => closeMysqlPool())
