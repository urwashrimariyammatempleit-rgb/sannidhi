import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import { after, test } from 'node:test'
import { closeMysqlPool, getMysqlPool, withMysqlTransaction } from '../src/config/mysql.js'
import { listBanks } from '../src/services/bankRepository.js'
import {
  createSalesItem,
  deleteSalesItem,
  listSalesItems,
  updateSalesItem,
} from '../src/services/salesItemRepository.js'
import {
  createSalesTransaction,
  SalesTransactionConflictError,
} from '../src/services/salesTransactionRepository.js'
import type { NewSalesTransaction } from '../src/models/sales.js'

const enabled = process.env.RUN_MYSQL_TESTS === 'true'
if (
  enabled &&
  (!['127.0.0.1', 'localhost', '::1'].includes(process.env.DB_HOST?.toLowerCase() ?? '') ||
    !process.env.DB_NAME?.toLowerCase().includes('test'))
) {
  throw new Error('MySQL repository tests require a local test database.')
}

test('encrypted bank accounts can be read through the MySQL repository', { skip: !enabled }, async () => {
  const banks = await listBanks()
  assert.ok(banks.length > 0)
  assert.ok(banks.every((bank) => bank.accountNumber.length > 0))
})

test('sales items are created, updated, listed, and deleted in MySQL', { skip: !enabled }, async () => {
  const name = `mysql-repository-test-${randomUUID()}`
  let itemId: string | undefined
  try {
    const created = await createSalesItem({
      name,
      priceRupees: 12.34,
      gstPercent: 5,
      isActive: true,
    })
    itemId = created.id
    assert.equal(created.priceRupees, 12.34)
    assert.ok((await listSalesItems()).some((item) => item.id === created.id))

    const updated = await updateSalesItem(created.id, { priceRupees: 20.01, isActive: false })
    assert.equal(updated.priceRupees, 20.01)
    assert.equal(updated.isActive, false)
    assert.equal((await listSalesItems(true)).some((item) => item.id === created.id), false)

    await deleteSalesItem(created.id)
    itemId = undefined
    assert.equal((await listSalesItems()).some((item) => item.id === created.id), false)
  } finally {
    if (itemId) await deleteSalesItem(itemId)
  }
})

test('sales billing is idempotent and rejects a reused key with different details', { skip: !enabled }, async () => {
  const [items] = await getMysqlPool().execute<Array<RowDataPacket & { id: string; is_active: number | boolean }>>(
    'SELECT id, is_active FROM sales_items WHERE is_active = TRUE ORDER BY id LIMIT 1',
  )
  assert.ok(items[0])
  const input: NewSalesTransaction = {
    idempotencyKey: `mysql-test-${randomUUID()}`,
    paymentMethod: 'cash',
    items: [{ salesItemId: items[0].id, quantity: 1 }],
  }
  const first = await createSalesTransaction(input)
  const retry = await createSalesTransaction(input)
  assert.equal(first.created, true)
  assert.equal(retry.created, false)
  assert.equal(retry.transaction.receiptNumber, first.transaction.receiptNumber)
  await assert.rejects(
    createSalesTransaction({ ...input, items: [{ salesItemId: items[0].id, quantity: 2 }] }),
    SalesTransactionConflictError,
  )
})

test('UPI sales receipts keep encrypted bank account snapshots', { skip: !enabled }, async () => {
  const bank = (await listBanks(true))[0]
  const [items] = await getMysqlPool().execute<Array<RowDataPacket & { id: string }>>(
    'SELECT id FROM sales_items WHERE is_active = TRUE ORDER BY id LIMIT 1',
  )
  assert.ok(bank)
  assert.ok(items[0])
  const result = await createSalesTransaction({
    idempotencyKey: `mysql-upi-${randomUUID()}`,
    paymentMethod: 'upi',
    bankId: bank.id,
    items: [{ salesItemId: items[0].id, quantity: 1 }],
  })
  assert.equal(result.transaction.bankId, bank.id)
  assert.equal(typeof result.transaction.bankAccountNumber, 'string')
  assert.equal(
    result.transaction.bankName,
    `${bank.bankName} – ${bank.branch}`,
  )
})

test('two users can bill concurrently without duplicate sales receipts', { skip: !enabled }, async () => {
  const [users] = await getMysqlPool().execute<Array<RowDataPacket & { id: string }>>(
    'SELECT id FROM users ORDER BY id LIMIT 2',
  )
  const [items] = await getMysqlPool().execute<Array<RowDataPacket & { id: string; is_active: number | boolean }>>(
    'SELECT id, is_active FROM sales_items WHERE is_active = TRUE ORDER BY id LIMIT 1',
  )
  assert.equal(users.length, 2)
  assert.ok(items[0])
  const create = (userId: string, idempotencyKey: string) => createSalesTransaction(
    {
      idempotencyKey,
      paymentMethod: 'cash',
      items: [{ salesItemId: items[0].id, quantity: 1 }],
    },
    userId,
  )
  const [first, second] = await Promise.all([
    create(users[0].id, `mysql-concurrent-${randomUUID()}`),
    create(users[1].id, `mysql-concurrent-${randomUUID()}`),
  ])
  assert.notEqual(first.transaction.receiptNumber, second.transaction.receiptNumber)
  assert.equal(first.transaction.createdByUserId, users[0].id)
  assert.equal(second.transaction.createdByUserId, users[1].id)
})

test('a failed billing transaction rolls back its financial receipt', { skip: !enabled }, async () => {
  const id = randomUUID()
  await assert.rejects(
    withMysqlTransaction(async (connection) => {
      await connection.execute(
        `INSERT INTO financial_receipts
         (id, receipt_type, receipt_number, financial_year_start, created_at, total_amount, status)
         VALUES (?, 'TEST', ?, 2026, UTC_TIMESTAMP(3), '1.00', 'ACTIVE')`,
        [id, `R-${id}`],
      )
      throw new Error('force transaction rollback')
    }),
    /force transaction rollback/,
  )
  const [rows] = await getMysqlPool().execute<Array<RowDataPacket & { record_count: number }>>(
    'SELECT COUNT(*) AS record_count FROM financial_receipts WHERE id = ?',
    [id],
  )
  assert.equal(Number(rows[0].record_count), 0)
})

after(async () => closeMysqlPool())
