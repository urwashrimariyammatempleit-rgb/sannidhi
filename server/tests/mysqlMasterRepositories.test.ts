import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { RowDataPacket } from 'mysql2'
import { after, test } from 'node:test'
import { closeMysqlPool, getMysqlPool, withMysqlTransaction } from '../src/config/mysql.js'
import { listBanks } from '../src/services/bankRepository.js'
import {
  addDeity,
  editDeity,
  listDeities,
  removeDeity,
} from '../src/services/deityRepository.js'
import {
  addCoupon,
  addCouponGroup,
  editCoupon,
  editCouponGroup,
  listCouponGroups,
  listCoupons,
  removeCoupon,
  removeCouponGroup,
} from '../src/services/couponRepository.js'
import {
  cancelCouponTransaction,
  createCouponTransaction,
  listCouponTransactions,
  CouponTransactionConflictError,
} from '../src/services/couponTransactionRepository.js'
import {
  addDonationType,
  editDonationType,
  listDonationTypes,
  removeDonationType,
} from '../src/services/donationTypeRepository.js'
import {
  createDonationBooking,
  getDonationBookingById,
  listDonationBookings,
  DonationBookingConflictError,
} from '../src/services/donationBookingRepository.js'
import {
  createMiscellaneousReceipt,
  getMiscellaneousReceiptById,
  listMiscellaneousReceipts,
  MiscellaneousReceiptConflictError,
} from '../src/services/miscellaneousReceiptRepository.js'
import {
  createHall,
  createHallCharge,
  createHallFloor,
  deleteHall,
  deleteHallCharge,
  deleteHallFloor,
  listHalls,
  listHallCharges,
  listHallFloors,
  updateHall,
  updateHallCharge,
  updateHallFloor,
} from '../src/services/hallSettingsRepository.js'
import {
  createHallBooking,
  getHallBookedDates,
  HallBookingConflictError,
  listHallBookings,
} from '../src/services/hallBookingRepository.js'
import { cancelReceipt } from '../src/services/receiptCancellationRepository.js'
import { issueMysqlReceiptNumber } from '../src/services/mysqlSequences.js'
import {
  addNityaSeva,
  editNityaSeva,
  listNityaSevas,
  removeNityaSeva,
  resetNityaSevaTokenCounter,
} from '../src/services/nityaSevaRepository.js'
import {
  createNityaSevaBooking,
  NityaSevaBookingConflictError,
} from '../src/services/nityaSevaBookingRepository.js'
import { miscellaneousReceiptItemsRepository } from '../src/services/namedMasterRepository.js'
import { addSevedar } from '../src/services/sevedarRepository.js'
import { encryptSensitiveField, loadSensitiveDataKey } from '../src/utils/sensitiveData.js'
import {
  createSalesItem,
  deleteSalesItem,
  listSalesItems,
  updateSalesItem,
} from '../src/services/salesItemRepository.js'
import {
  addShashwathaSeva,
  editShashwathaSeva,
  listShashwathaSevas,
  removeShashwathaSeva,
} from '../src/services/shashwathaSevaRepository.js'
import {
  createShashwathaSevaBooking,
  getShashwathaSevaBookingById,
  listShashwathaSevaBookings,
  ShashwathaSevaBookingConflictError,
} from '../src/services/shashwathaSevaBookingRepository.js'
import {
  createUser,
  deleteUser,
  getSessionUserByToken,
  listPermissions,
  listUsers,
  login,
  savePermission,
  updateUser,
} from '../src/services/userRepository.js'
import {
  createSalesTransaction,
  listSalesTransactions,
  SalesTransactionConflictError,
} from '../src/services/salesTransactionRepository.js'
import type { NewSalesTransaction } from '../src/models/sales.js'

const enabled = process.env.RUN_MYSQL_TESTS === 'true'
if (enabled) {
  await loadSensitiveDataKey()
}
if (
  enabled &&
  (!['127.0.0.1', 'localhost', '::1'].includes(process.env.DB_HOST?.toLowerCase() ?? '') ||
    !process.env.DB_NAME?.toLowerCase().includes('test'))
) {
  throw new Error('MySQL repository tests require a local test database.')
}

async function createTestSevedarWithPan() {
  const sevedar = await addSevedar({
    firstName: 'Local',
    lastName: `Booking-${randomUUID()}`,
    primaryMobile: `${Math.floor(1000000000 + Math.random() * 9000000000)}`,
    address: 'Local integration test',
  })
  const panCardNumber = `TEST-PAN-${randomUUID()}`
  const encryptedPan = encryptSensitiveField(panCardNumber)
  await getMysqlPool().execute(
    `UPDATE sevedars SET pan_ciphertext = ?, pan_nonce = ?, pan_auth_tag = ?,
       pan_key_version = ? WHERE id = ?`,
    [
      encryptedPan.ciphertext,
      encryptedPan.nonce,
      encryptedPan.authTag,
      encryptedPan.keyVersion,
      sevedar.id,
    ],
  )
  return { ...sevedar, panCardNumber }
}

test('encrypted bank accounts can be read through the MySQL repository', { skip: !enabled }, async () => {
  const banks = await listBanks()
  assert.ok(banks.length > 0)
  assert.ok(banks.every((bank) => bank.accountNumber.length > 0))
})

test('deities are created, updated, listed, and removed in MySQL', { skip: !enabled }, async () => {
  const name = `mysql-repository-test-${randomUUID()}`
  let deityId: string | undefined
  try {
    const created = await addDeity({ name })
    deityId = created.id
    assert.ok((await listDeities()).some((deity) => deity.id === created.id))
    const updated = await editDeity(created.id, { name: `${name}-updated` })
    assert.equal(updated.name, `${name}-updated`)
    await removeDeity(created.id)
    deityId = undefined
    assert.equal((await listDeities()).some((deity) => deity.id === created.id), false)
  } finally {
    if (deityId) await removeDeity(deityId)
  }
})

test('coupon groups and coupons are created, updated, listed, and removed in MySQL', { skip: !enabled }, async () => {
  const suffix = randomUUID()
  let deityId: string | undefined
  let groupId: string | undefined
  let couponId: string | undefined
  try {
    const deity = await addDeity({ name: `mysql-coupon-deity-${suffix}` })
    deityId = deity.id
    const group = await addCouponGroup({ name: `mysql-coupon-group-${suffix}` })
    groupId = group.id
    assert.ok((await listCouponGroups()).some((record) => record.id === group.id))
    const updatedGroup = await editCouponGroup(group.id, { name: `mysql-coupon-group-updated-${suffix}` })
    assert.equal(updatedGroup.name, `mysql-coupon-group-updated-${suffix}`)

    const prefix = `C${Math.floor(10000 + Math.random() * 80000)}`
    const coupon = await addCoupon({
      serialPrefix: prefix,
      nameKn: `mysql-coupon-${suffix}`,
      deityId: deity.id,
      functionKey: null,
      bhatSevaPaymentRupees: 0,
      rateRupees: 18.5,
      isActive: true,
    })
    couponId = coupon.id
    assert.ok((await listCoupons()).some((record) => record.id === coupon.id))
    const updatedCoupon = await editCoupon(coupon.id, {
      groupId: group.id,
      rateRupees: 25,
    })
    assert.equal(updatedCoupon.groupId, group.id)
    assert.equal(updatedCoupon.rateRupees, 25)

    await removeCoupon(coupon.id)
    couponId = undefined
    await removeCouponGroup(group.id)
    groupId = undefined
    await removeDeity(deity.id)
    deityId = undefined
  } finally {
    if (couponId) await removeCoupon(couponId)
    if (groupId) await removeCouponGroup(groupId)
    if (deityId) await removeDeity(deityId)
  }
})

test('coupon billing is atomic, idempotent, cancellable, and records receipt history', { skip: !enabled }, async () => {
  const coupon = (await listCoupons()).find((record) => record.isActive)
  assert.ok(coupon)
  const [users] = await getMysqlPool().execute<Array<RowDataPacket & { id: string }>>(
    'SELECT id FROM users ORDER BY id LIMIT 1',
  )
  assert.ok(users[0])
  const input = {
    idempotencyKey: `mysql-coupon-${randomUUID()}`,
    paymentMethod: 'cash' as const,
    bankId: null,
    items: [{ couponId: coupon.id, quantity: 2 }],
  }
  const first = await createCouponTransaction(input, users[0].id)
  const retry = await createCouponTransaction(input, users[0].id)
  assert.equal(first.created, true)
  assert.equal(retry.created, false)
  assert.equal(retry.transaction.receiptNumber, first.transaction.receiptNumber)
  assert.equal(first.transaction.items[0].couponNumbers?.length, 2)
  await assert.rejects(
    createCouponTransaction({ ...input, items: [{ couponId: coupon.id, quantity: 3 }] }, users[0].id),
    CouponTransactionConflictError,
  )
  const cancelled = await cancelCouponTransaction(
    first.transaction.id,
    users[0].id,
    'Integration test cancellation',
  )
  assert.equal(cancelled.status, 'CANCELLED')
  assert.equal(cancelled.cancelledByUserId, users[0].id)
  assert.equal(cancelled.cancellationReason, 'Integration test cancellation')
  assert.ok((await listCouponTransactions()).some((record) => record.id === cancelled.id))
})

test('UPI coupon receipts store bank account snapshots encrypted', { skip: !enabled }, async () => {
  const bank = (await listBanks(true))[0]
  const coupon = (await listCoupons()).find((record) => record.isActive)
  assert.ok(bank)
  assert.ok(coupon)
  const transaction = await createCouponTransaction({
    idempotencyKey: `mysql-coupon-upi-${randomUUID()}`,
    paymentMethod: 'upi',
    bankId: bank.id,
    items: [{ couponId: coupon.id, quantity: 1 }],
  })
  assert.equal(transaction.transaction.bankId, bank.id)
  assert.equal(transaction.transaction.bankName, `${bank.bankName} – ${bank.branch}`)
  assert.equal(transaction.transaction.bankAccountNumber, bank.accountNumber)
})

test('users and permissions are persisted in MySQL and authenticate with signed sessions', { skip: !enabled }, async () => {
  const username = `mysql-user-${randomUUID()}`
  const password = `test-password-${randomUUID()}`
  let userId: string | undefined
  try {
    const created = await createUser({
      name: 'MySQL Test User',
      mobile: `${Math.floor(1000000000 + Math.random() * 9000000000)}`,
      username,
      password,
    })
    userId = created.id
    assert.ok((await listUsers()).some((user) => user.id === created.id))

    const permission = await savePermission({
      userId: created.id,
      roles: ['COUNTER_USER'],
      moduleKeys: ['reports'],
    })
    assert.deepEqual(permission.roles, ['COUNTER_USER'])
    assert.ok((await listPermissions()).some((entry) => entry.userId === created.id))

    const updated = await updateUser(created.id, {
      name: 'Updated MySQL Test User',
      mobile: created.mobile,
      username: created.username,
    })
    assert.equal(updated.name, 'Updated MySQL Test User')
    const session = await login(username.toUpperCase(), password)
    assert.equal(session.user.id, created.id)
    assert.equal((await getSessionUserByToken(session.token))?.id, created.id)

    await deleteUser(created.id, 'test-actor-id')
    userId = undefined
    assert.equal((await listUsers()).some((user) => user.id === created.id), false)
  } finally {
    if (userId) await deleteUser(userId, 'test-actor-id')
  }
})

test('donation types are created, updated, listed, and removed in MySQL', { skip: !enabled }, async () => {
  const donationType = `mysql-test-${randomUUID()}`
  let donationTypeId: string | undefined
  try {
    const created = await addDonationType({
      donationType,
      amount: 125.5,
      isCorpusFund: false,
      ledgerName: 'Test ledger',
      linkWithInventory: false,
    })
    donationTypeId = created.id
    assert.ok((await listDonationTypes()).some((record) => record.id === created.id))
    const updated = await editDonationType(created.id, {
      donationType: `${donationType}-updated`,
      amount: 250,
      isCorpusFund: true,
      ledgerName: 'Updated test ledger',
      linkWithInventory: true,
    })
    assert.equal(updated.amount, 250)
    assert.equal(updated.isCorpusFund, true)
    await removeDonationType(created.id)
    donationTypeId = undefined
    assert.equal((await listDonationTypes()).some((record) => record.id === created.id), false)
  } finally {
    if (donationTypeId) await removeDonationType(donationTypeId)
  }
})

test('donation receipts persist encrypted snapshots and enforce idempotency', { skip: !enabled }, async () => {
  const donationType = (await listDonationTypes())[0]
  assert.ok(donationType)
  const sevedar = await addSevedar({
    firstName: 'Test',
    lastName: `Donor-${randomUUID()}`,
    primaryMobile: `${Math.floor(1000000000 + Math.random() * 9000000000)}`,
    address: 'Local integration test',
  })
  const user = (await listUsers())[0]
  assert.ok(user)
  const input = {
    idempotencyKey: `mysql-donation-${randomUUID()}`,
    sevedarId: sevedar.id,
    donationIn: 'AMOUNT' as const,
    remarks: 'Local integration test',
    paymentMode: 'CASH' as const,
    items: [{ donationTypeId: donationType.id, amountRupees: 125.75 }],
  }
  const first = await createDonationBooking(input, user.id)
  const retry = await createDonationBooking(input, user.id)
  assert.equal(first.created, true)
  assert.equal(retry.created, false)
  assert.equal(first.booking.totalAmountRupees, 125.75)
  assert.equal(retry.booking.receiptNumber, first.booking.receiptNumber)
  assert.equal((await getDonationBookingById(first.booking.id))?.sevedar.panCardNumber, '')
  assert.ok((await listDonationBookings()).some((booking) => booking.id === first.booking.id))
  await assert.rejects(
    createDonationBooking({ ...input, remarks: 'changed request' }, user.id),
    DonationBookingConflictError,
  )
})

test('miscellaneous receipts persist partial payments and encrypted account snapshots', { skip: !enabled }, async () => {
  const group = await miscellaneousReceiptItemsRepository.create({ name: `mysql-misc-${randomUUID()}` })
  const sevedar = await addSevedar({
    firstName: 'Test',
    lastName: `Misc-${randomUUID()}`,
    primaryMobile: `${Math.floor(1000000000 + Math.random() * 9000000000)}`,
    address: 'Local integration test',
  })
  const bank = (await listBanks(true))[0]
  const user = (await listUsers())[0]
  assert.ok(bank)
  assert.ok(user)
  const input = {
    idempotencyKey: `mysql-misc-${randomUUID()}`,
    sevedarId: sevedar.id,
    remarks: 'Local integration test',
    paymentMode: 'UPI' as const,
    bankId: bank.id,
    amountReceivedRupees: 50,
    items: [{ itemId: group.id, amountRupees: 100 }],
  }
  const first = await createMiscellaneousReceipt(input, user.id)
  const retry = await createMiscellaneousReceipt(input, user.id)
  assert.equal(first.created, true)
  assert.equal(retry.created, false)
  assert.equal(first.receipt.payment.balanceAmountRupees, 50)
  assert.equal(first.receipt.payment.status, 'PARTIAL')
  assert.equal(first.receipt.payment.bankAccountNumber, bank.accountNumber)
  assert.equal((await getMiscellaneousReceiptById(first.receipt.id))?.payment.bankName, `${bank.bankName} – ${bank.branch}`)
  assert.ok((await listMiscellaneousReceipts()).some((receipt) => receipt.id === first.receipt.id))
  await assert.rejects(
    createMiscellaneousReceipt({ ...input, amountReceivedRupees: 75 }, user.id),
    MiscellaneousReceiptConflictError,
  )
})

test('donation, miscellaneous, coupon, and sales billing is concurrent, idempotent, and cancellable', { skip: !enabled }, async () => {
  const [users] = await getMysqlPool().execute<Array<RowDataPacket & { id: string }>>(
    'SELECT id FROM users ORDER BY id LIMIT 2',
  )
  const coupon = (await listCoupons()).find((record) => record.isActive)
  const donationType = (await listDonationTypes())[0]
  const miscItem = (await miscellaneousReceiptItemsRepository.list())[0]
  const salesItem = (await listSalesItems()).find((record) => record.isActive)
  assert.equal(users.length, 2)
  assert.ok(coupon)
  assert.ok(donationType)
  assert.ok(miscItem)
  assert.ok(salesItem)

  const sevedar = await addSevedar({
    firstName: 'Local',
    lastName: `Concurrent-${randomUUID()}`,
    primaryMobile: `${Math.floor(1000000000 + Math.random() * 9000000000)}`,
    address: 'Local integration test',
  })
  const suffix = randomUUID()
  const couponInput = {
    idempotencyKey: `mysql-concurrent-coupon-${suffix}`,
    paymentMethod: 'cash' as const,
    bankId: null,
    items: [{ couponId: coupon.id, quantity: 1 }],
  }
  const donationInput = {
    idempotencyKey: `mysql-concurrent-donation-${suffix}`,
    sevedarId: sevedar.id,
    donationIn: 'AMOUNT' as const,
    remarks: 'Local integration test',
    paymentMode: 'CASH' as const,
    items: [{ donationTypeId: donationType.id, amountRupees: 11 }],
  }
  const miscellaneousInput = {
    idempotencyKey: `mysql-concurrent-misc-${suffix}`,
    sevedarId: sevedar.id,
    remarks: 'Local integration test',
    paymentMode: 'CASH' as const,
    amountReceivedRupees: 12,
    items: [{ itemId: miscItem.id, amountRupees: 12 }],
  }
  const salesInput = {
    idempotencyKey: `mysql-concurrent-sales-${suffix}`,
    paymentMethod: 'cash' as const,
    items: [{ salesItemId: salesItem.id, quantity: 1 }],
  }

  const [couponPair, donationPair, miscellaneousPair, salesPair] = await Promise.all([
    Promise.all(users.map((user) => createCouponTransaction(
      { ...couponInput, idempotencyKey: `${couponInput.idempotencyKey}-${user.id}` },
      user.id,
    ))),
    Promise.all(users.map((user) => createDonationBooking(
      { ...donationInput, idempotencyKey: `${donationInput.idempotencyKey}-${user.id}` },
      user.id,
    ))),
    Promise.all(users.map((user) => createMiscellaneousReceipt(
      { ...miscellaneousInput, idempotencyKey: `${miscellaneousInput.idempotencyKey}-${user.id}` },
      user.id,
    ))),
    Promise.all(users.map((user) => createSalesTransaction(
      { ...salesInput, idempotencyKey: `${salesInput.idempotencyKey}-${user.id}` },
      user.id,
    ))),
  ])
  for (const [index, result] of couponPair.entries()) {
    assert.equal(result.created, true)
    assert.equal(result.transaction.createdByUserId, users[index].id)
  }
  for (const [index, result] of donationPair.entries()) {
    assert.equal(result.created, true)
    assert.equal(result.booking.createdByUserId, users[index].id)
  }
  for (const [index, result] of miscellaneousPair.entries()) {
    assert.equal(result.created, true)
    assert.equal(result.receipt.createdByUserId, users[index].id)
  }
  for (const [index, result] of salesPair.entries()) {
    assert.equal(result.created, true)
    assert.equal(result.transaction.createdByUserId, users[index].id)
  }
  assert.equal(new Set(couponPair.map((result) => result.transaction.receiptNumber)).size, 2)
  assert.equal(new Set(donationPair.map((result) => result.booking.receiptNumber)).size, 2)
  assert.equal(new Set(miscellaneousPair.map((result) => result.receipt.receiptNumber)).size, 2)
  assert.equal(new Set(salesPair.map((result) => result.transaction.receiptNumber)).size, 2)

  const repeatedCouponInput = { ...couponInput, idempotencyKey: `mysql-repeat-coupon-${suffix}` }
  const repeatedCoupon = await Promise.all([
    createCouponTransaction(repeatedCouponInput, users[0].id),
    createCouponTransaction(repeatedCouponInput, users[1].id),
  ])
  assert.deepEqual(repeatedCoupon.map((result) => result.created).sort(), [false, true])
  assert.equal(repeatedCoupon[0].transaction.receiptNumber, repeatedCoupon[1].transaction.receiptNumber)

  for (const [module, id] of [
    ['coupons', couponPair[0].transaction.id],
    ['donation', donationPair[0].booking.id],
    ['miscellaneous', miscellaneousPair[0].receipt.id],
    ['sales', salesPair[0].transaction.id],
  ] as const) {
    const cancelled = await cancelReceipt(module, id, users[0].id, 'Local integration test cancellation')
    assert.equal(cancelled.status, 'CANCELLED')
    assert.equal(cancelled.cancelledByUserId, users[0].id)
  }
  assert.equal(
    (await listCouponTransactions()).find((record) => record.id === couponPair[0].transaction.id)?.status,
    'CANCELLED',
  )
  assert.equal(
    (await listDonationBookings()).find((record) => record.id === donationPair[0].booking.id)?.status,
    'CANCELLED',
  )
  assert.equal(
    (await listMiscellaneousReceipts()).find((record) => record.id === miscellaneousPair[0].receipt.id)?.status,
    'CANCELLED',
  )
  assert.equal(
    (await listSalesTransactions()).find((record) => record.id === salesPair[0].transaction.id)?.status,
    'CANCELLED',
  )
})

test('Nitya and Shashwatha Seva masters are stored in MySQL', { skip: !enabled }, async () => {
  const deity = await addDeity({ name: `mysql-seva-test-${randomUUID()}` })
  let nityaSevaId: string | undefined
  let shashwathaSevaId: string | undefined
  try {
    const nityaInput = {
      sevaNumber: 900000 + Math.floor(Math.random() * 9999),
      deityId: deity.id,
      sevaName: `mysql-nitya-${randomUUID()}`,
      amount: 125,
      tokenPrefix: 'TN',
      bhatSevaPayment: 0,
      actualExpense: 0,
      sevaToGod: 0,
      minimumAmount: 0,
      ledgerName: 'Test ledger',
      isAmountEditable: false,
      requireSevedarDetails: false,
      disableSevaDate: false,
      isCapping: false,
      linkWithInventory: false,
    }
    const deityExists = async (deityId: string) =>
      (await listDeities()).some((record) => record.id === deityId)
    const nitya = await addNityaSeva(nityaInput, deityExists)
    nityaSevaId = nitya.id
    assert.ok((await listNityaSevas()).some((record) => record.id === nitya.id))
    const updatedNitya = await editNityaSeva(nitya.id, {
      ...nityaInput,
      sevaName: `${nitya.sevaName}-updated`,
    }, deityExists)
    assert.equal(updatedNitya.sevaName, `${nitya.sevaName}-updated`)

    const shashwathaInput = {
      deityId: deity.id,
      sevaName: `mysql-shashwatha-${randomUUID()}`,
      amount: 500,
      tokenPrefix: 'TS',
      bhatSevaPayment: 0,
      actualExpense: 0,
      sevaToGod: 0,
      minimumAmount: 0,
      ledgerName: 'Test ledger',
      isAmountEditable: false,
      requireSevedarDetails: false,
      disableSevaDate: false,
      isCapping: false,
      linkWithInventory: false,
    }
    const shashwatha = await addShashwathaSeva(shashwathaInput, deityExists)
    shashwathaSevaId = shashwatha.id
    assert.ok((await listShashwathaSevas()).some((record) => record.id === shashwatha.id))
    const updatedShashwatha = await editShashwathaSeva(
      shashwatha.id,
      { ...shashwathaInput, amount: 750 },
      deityExists,
    )
    assert.equal(updatedShashwatha.amount, 750)

    await removeNityaSeva(nitya.id)
    nityaSevaId = undefined
    await removeShashwathaSeva(shashwatha.id)
    shashwathaSevaId = undefined
  } finally {
    if (nityaSevaId) await removeNityaSeva(nityaSevaId)
    if (shashwathaSevaId) await removeShashwathaSeva(shashwathaSevaId)
    await removeDeity(deity.id)
  }
})

test('Nitya Seva bookings reserve unique tokens and are encrypted and idempotent', { skip: !enabled }, async () => {
  const seva = (await listNityaSevas())[0]
  const sevedar = await createTestSevedarWithPan()
  const bank = (await listBanks(true))[0]
  const user = (await listUsers())[0]
  assert.ok(seva)
  assert.ok(sevedar)
  assert.ok(bank)
  assert.ok(user)
  const input = {
    idempotencyKey: `mysql-nitya-${randomUUID()}`,
    sevedarId: sevedar.id,
    sevaInNameOf: 'Local test',
    remarks: 'Local integration test',
    sendPrasad: false,
    paymentMode: 'UPI' as const,
    bankId: bank.id,
    amountReceivedRupees: seva.amount,
    items: [{
      nityaSevaId: seva.id,
      quantity: 1,
      performanceDate: new Date().toISOString().slice(0, 10),
    }],
  }
  const first = await createNityaSevaBooking(input, user.id)
  const retry = await createNityaSevaBooking(input, user.id)
  assert.equal(first.created, true)
  assert.equal(retry.created, false)
  assert.equal(first.booking.receiptNumber, retry.booking.receiptNumber)
  assert.ok(first.booking.items[0].tokenNumber)
  assert.equal(first.booking.sevedar.panCardNumber, sevedar.panCardNumber)
  assert.equal(first.booking.payment.bankAccountNumber, bank.accountNumber)
  assert.equal(first.booking.payment.status, 'PAID')
  await assert.rejects(
    createNityaSevaBooking({ ...input, remarks: 'Changed request' }, user.id),
    NityaSevaBookingConflictError,
  )
  await resetNityaSevaTokenCounter(seva.id)
  const afterReset = await createNityaSevaBooking({
    ...input,
    idempotencyKey: `mysql-nitya-reset-${randomUUID()}`,
  }, user.id)
  assert.equal(afterReset.booking.items[0].tokenNumber, 1)

  const [snapshotRows] = await getMysqlPool().execute<Array<RowDataPacket & {
    pan_ciphertext: Buffer
    account_ciphertext: Buffer | null
  }>>(
    `SELECT b.sevedar_pan_ciphertext AS pan_ciphertext,
       p.bank_account_ciphertext AS account_ciphertext
     FROM nitya_seva_bookings b
     JOIN receipt_payments p ON p.receipt_id = b.receipt_id
     WHERE b.receipt_id = ?`,
    [first.booking.id],
  )
  assert.ok(snapshotRows[0])
  assert.notEqual(snapshotRows[0].pan_ciphertext.toString('utf8'), sevedar.panCardNumber)
  assert.ok(snapshotRows[0].account_ciphertext)
  assert.notEqual(snapshotRows[0].account_ciphertext.toString('utf8'), bank.accountNumber)
})

test('MySQL receipt sequences stay unique concurrently and switch fiscal year at IST midnight', { skip: !enabled }, async () => {
  const issueAt = (date: string) => withMysqlTransaction(
    (connection) => issueMysqlReceiptNumber(connection, 'DO', new Date(date)),
  )
  const sameYearNumbers = await Promise.all(
    Array.from({ length: 8 }, () => issueAt('2026-12-18T12:00:00.000Z')),
  )
  assert.equal(new Set(sameYearNumbers).size, sameYearNumbers.length)
  const beforeIstYearBoundary = await issueAt('2027-03-31T18:29:59.000Z')
  const atIstYearBoundary = await issueAt('2027-03-31T18:30:00.000Z')
  assert.match(beforeIstYearBoundary, /^DO26\/27-\d{3}$/)
  assert.match(atIstYearBoundary, /^DO27\/28-\d{3}$/)
})

test('Shashwatha Seva bookings persist receipt and encrypted payment snapshots idempotently', { skip: !enabled }, async () => {
  const seva = (await listShashwathaSevas())[0]
  const sevedar = await createTestSevedarWithPan()
  const bank = (await listBanks(true))[0]
  const user = (await listUsers())[0]
  assert.ok(seva)
  assert.ok(sevedar)
  assert.ok(bank)
  assert.ok(user)
  const input = {
    idempotencyKey: `mysql-shashwatha-${randomUUID()}`,
    sevedarId: sevedar.id,
    sevaInNameOf: 'Local test',
    remarks: 'Local integration test',
    sendPrasad: true,
    paymentMode: 'UPI' as const,
    bankId: bank.id,
    amountReceivedRupees: seva.amount,
    items: [{
      shashwathaSevaId: seva.id,
      quantity: 1,
      performanceDate: new Date().toISOString().slice(0, 10),
    }],
  }
  const first = await createShashwathaSevaBooking(input, user.id)
  const retry = await createShashwathaSevaBooking(input, user.id)
  assert.equal(first.created, true)
  assert.equal(retry.created, false)
  assert.equal(first.booking.receiptNumber, retry.booking.receiptNumber)
  assert.equal(first.booking.payment.bankAccountNumber, bank.accountNumber)
  assert.equal(first.booking.payment.status, 'PAID')
  assert.equal((await getShashwathaSevaBookingById(first.booking.id))?.sevedar.panCardNumber, sevedar.panCardNumber)
  assert.ok((await listShashwathaSevaBookings()).some((booking) => booking.id === first.booking.id))
  await assert.rejects(
    createShashwathaSevaBooking({ ...input, remarks: 'Changed request' }, user.id),
    ShashwathaSevaBookingConflictError,
  )
})

test('miscellaneous item masters are stored in MySQL', { skip: !enabled }, async () => {
  const name = `mysql-misc-${randomUUID()}`
  let itemId: string | undefined
  try {
    const created = await miscellaneousReceiptItemsRepository.create({ name })
    itemId = created.id
    assert.ok((await miscellaneousReceiptItemsRepository.list()).some((item) => item.id === created.id))
    const updated = await miscellaneousReceiptItemsRepository.update(created.id, { name: `${name}-updated` })
    assert.equal(updated.name, `${name}-updated`)
    await miscellaneousReceiptItemsRepository.remove(created.id)
    itemId = undefined
  } finally {
    if (itemId) await miscellaneousReceiptItemsRepository.remove(itemId)
  }
})

test('hall floors, halls, and charges are stored in MySQL', { skip: !enabled }, async () => {
  const suffix = randomUUID()
  let floorId: string | undefined
  let hallId: string | undefined
  let chargeId: string | undefined
  try {
    const floor = await createHallFloor({ name: `mysql-floor-${suffix}` })
    floorId = floor.id
    assert.ok((await listHallFloors()).some((record) => record.id === floor.id))
    const updatedFloor = await updateHallFloor(floor.id, { name: `mysql-floor-updated-${suffix}` })
    assert.equal(updatedFloor.name, `mysql-floor-updated-${suffix}`)

    const hall = await createHall({ name: `mysql-hall-${suffix}`, floorId: floor.id })
    hallId = hall.id
    assert.ok((await listHalls()).some((record) => record.id === hall.id))
    const updatedHall = await updateHall(hall.id, { name: `mysql-hall-updated-${suffix}`, floorId: floor.id })
    assert.equal(updatedHall.name, `mysql-hall-updated-${suffix}`)

    const charge = await createHallCharge({
      hallId: hall.id,
      chargeName: `mysql-charge-${suffix}`,
      amountRupees: 150.25,
      cgstPercent: 9,
      sgstPercent: 9,
    })
    chargeId = charge.id
    assert.ok((await listHallCharges()).some((record) => record.id === charge.id))
    const updatedCharge = await updateHallCharge(charge.id, {
      hallId: hall.id,
      chargeName: `mysql-charge-updated-${suffix}`,
      amountRupees: 175.5,
      cgstPercent: 5,
      sgstPercent: 5,
    })
    assert.equal(updatedCharge.amountRupees, 175.5)

    await deleteHallCharge(charge.id)
    chargeId = undefined
    await deleteHall(hall.id)
    hallId = undefined
    await deleteHallFloor(floor.id)
    floorId = undefined
  } finally {
    if (chargeId) await deleteHallCharge(chargeId)
    if (hallId) await deleteHall(hallId)
    if (floorId) await deleteHallFloor(floorId)
  }
})

test('Hall bookings claim slots transactionally and cancellation preserves history while freeing the slot', { skip: !enabled }, async () => {
  const suffix = randomUUID()
  const user = (await listUsers())[0]
  const bank = (await listBanks(true))[0]
  assert.ok(user)
  assert.ok(bank)
  const floor = await createHallFloor({ name: `mysql-booking-floor-${suffix}` })
  const hall = await createHall({ name: `mysql-booking-hall-${suffix}`, floorId: floor.id })
  const charge = await createHallCharge({
    hallId: hall.id,
    chargeName: `mysql-booking-charge-${suffix}`,
    amountRupees: 150.25,
    cgstPercent: 9,
    sgstPercent: 9,
  })
  const bookingDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  const input = {
    idempotencyKey: `mysql-hall-${suffix}`,
    bookingDate,
    eventName: 'Local integration test',
    firstName: 'Test',
    lastName: 'Hall',
    mobileNumber: `${Math.floor(1000000000 + Math.random() * 9000000000)}`,
    city: 'Local test',
    pincode: '000000',
    address: 'Local integration test',
    comments: '',
    hallIds: [hall.id],
    paymentMode: 'ONLINE' as const,
    bankId: bank.id,
    transactionReference: 'local-test-reference',
    amountPaidRupees: 50.25,
  }
  const first = await createHallBooking(input, user.id)
  const retry = await createHallBooking(input, user.id)
  assert.equal(first.created, true)
  assert.equal(retry.created, false)
  assert.equal(first.booking.receiptNumber, retry.booking.receiptNumber)
  assert.equal(first.booking.totalAmountRupees, 177.29)
  assert.equal(first.booking.paymentStatus, 'PARTIAL')
  assert.ok((await getHallBookedDates(bookingDate, bookingDate))[bookingDate].includes(hall.id))
  await assert.rejects(
    createHallBooking({ ...input, comments: 'different request' }, user.id),
    HallBookingConflictError,
  )

  const [snapshotRows] = await getMysqlPool().execute<Array<RowDataPacket & {
    ciphertext: Buffer | null
    charge_id: string
  }>>(
    `SELECT p.bank_account_ciphertext AS ciphertext, l.charge_id
     FROM receipt_payments p
     JOIN hall_booking_lines l ON l.receipt_id = p.receipt_id
     WHERE p.receipt_id = ?`,
    [first.booking.id],
  )
  assert.equal(snapshotRows[0].charge_id, charge.id)
  assert.ok(snapshotRows[0].ciphertext)
  assert.notEqual(snapshotRows[0].ciphertext.toString('utf8'), bank.accountNumber)

  const cancelled = await cancelReceipt('hall', first.booking.id, user.id, 'Local test cancellation')
  assert.equal(cancelled.status, 'CANCELLED')
  assert.equal(cancelled.cancelledByUserId, user.id)
  assert.equal(
    (await getHallBookedDates(bookingDate, bookingDate))[bookingDate]?.includes(hall.id) ?? false,
    false,
  )
  assert.equal((await listHallBookings()).find((booking) => booking.id === first.booking.id)?.status, 'CANCELLED')
  await cancelReceipt('hall', first.booking.id, user.id, 'Repeated cancellation')
  const [events] = await getMysqlPool().execute<Array<RowDataPacket & { event_count: number }>>(
    'SELECT COUNT(*) AS event_count FROM receipt_cancellation_events WHERE receipt_id = ?',
    [first.booking.id],
  )
  assert.equal(Number(events[0].event_count), 1)

  const competingBookings = await Promise.allSettled([
    createHallBooking({ ...input, idempotencyKey: `mysql-hall-race-a-${suffix}` }, user.id),
    createHallBooking({ ...input, idempotencyKey: `mysql-hall-race-b-${suffix}` }, user.id),
  ])
  assert.equal(competingBookings.filter((result) => result.status === 'fulfilled').length, 1)
  const rejected = competingBookings.find((result) => result.status === 'rejected')
  assert.ok(rejected && rejected.status === 'rejected')
  assert.ok(rejected.reason instanceof HallBookingConflictError)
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
      await connection.execute(
        `INSERT INTO receipt_payments
         (id, receipt_id, mode, total_amount, amount_received, balance_amount, payment_status, created_at)
         VALUES (?, ?, 'CASH', '1.00', '1.00', '0.00', 'PAID', UTC_TIMESTAMP(3))`,
        [randomUUID(), id],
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
  const [paymentRows] = await getMysqlPool().execute<Array<RowDataPacket & { record_count: number }>>(
    'SELECT COUNT(*) AS record_count FROM receipt_payments WHERE receipt_id = ?',
    [id],
  )
  assert.equal(Number(paymentRows[0].record_count), 0)
})

after(async () => closeMysqlPool())
