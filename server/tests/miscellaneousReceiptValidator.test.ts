import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseMiscellaneousReceipt } from '../src/validators/miscellaneousReceiptValidator.js'

const receiptInput = {
  idempotencyKey: 'misc-receipt-test-0001',
  sevedarId: 'sevedar-1',
  remarks: '',
  amountReceivedRupees: 100,
  items: [{ itemId: 'item-1', amountRupees: 100 }],
}

test('Miscellaneous receipt accepts each supported payment mode', () => {
  assert.equal(parseMiscellaneousReceipt({ ...receiptInput, paymentMode: 'CASH' }).paymentMode, 'CASH')
  assert.equal(
    parseMiscellaneousReceipt({ ...receiptInput, paymentMode: 'UPI', bankId: 'bank-1' }).paymentMode,
    'UPI',
  )
  assert.equal(
    parseMiscellaneousReceipt({
      ...receiptInput,
      paymentMode: 'ONLINE',
      bankId: 'bank-1',
      transactionReference: 'txn-123',
    }).transactionReference,
    'txn-123',
  )
  const cheque = parseMiscellaneousReceipt({
    ...receiptInput,
    paymentMode: 'CHEQUE',
    bankId: 'bank-1',
    chequeNumber: '000123',
    chequeDate: '2026-12-13',
  })
  assert.equal(cheque.chequeNumber, '000123')
  assert.equal(cheque.chequeDate, '2026-12-13')
})

test('Miscellaneous receipt requires payment details appropriate to the selected mode', () => {
  assert.throws(
    () => parseMiscellaneousReceipt({ ...receiptInput, paymentMode: 'ONLINE' }),
    /Select a bank for ONLINE payments/,
  )
  assert.throws(
    () => parseMiscellaneousReceipt({ ...receiptInput, paymentMode: 'CHEQUE', bankId: 'bank-1' }),
    /Enter the cheque number/,
  )
  assert.throws(
    () => parseMiscellaneousReceipt({
      ...receiptInput,
      paymentMode: 'CHEQUE',
      bankId: 'bank-1',
      chequeNumber: '123',
      chequeDate: '2026-02-30',
    }),
    /Enter a valid cheque date/,
  )
  assert.throws(
    () => parseMiscellaneousReceipt({
      ...receiptInput,
      paymentMode: 'CASH',
      bankId: 'bank-1',
    }),
    /A bank cannot be selected for CASH payments/,
  )
})
