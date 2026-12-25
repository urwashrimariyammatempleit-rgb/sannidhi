import type { Request, Response } from 'express'
import { getSessionUser } from '../middleware/auth.js'
import { listUsers } from '../services/userRepository.js'
import { listNityaSevaBookings } from '../services/nityaSevaBookingRepository.js'
import { listShashwathaSevaBookings } from '../services/shashwathaSevaBookingRepository.js'
import { listDonationBookings } from '../services/donationBookingRepository.js'
import { listMiscellaneousReceipts } from '../services/miscellaneousReceiptRepository.js'
import { listCouponTransactions } from '../services/couponTransactionRepository.js'
import { listSalesTransactions } from '../services/salesTransactionRepository.js'
import { listHallBookings } from '../services/hallBookingRepository.js'

type ModuleKey = 'nitya' | 'shashwatha' | 'donation' | 'miscellaneous' | 'coupons' | 'sales' | 'hall'

type Totals = {
  cash: number
  cheque: number
  online: number
  pos: number
  upi: number
  other: number
  amount: number
}

function emptyTotals(): Totals {
  return { cash: 0, cheque: 0, online: 0, pos: 0, upi: 0, other: 0, amount: 0 }
}

function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function templeDateKey(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((datePart) => datePart.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function modeKey(mode: string): keyof Omit<Totals, 'amount'> {
  const value = mode.trim().toUpperCase()
  if (value === 'CASH') return 'cash'
  if (value === 'CHEQUE') return 'cheque'
  if (value === 'ONLINE') return 'online'
  if (value === 'POS') return 'pos'
  if (value === 'UPI') return 'upi'
  return 'other'
}

function paymentModeLabel(mode: string): string {
  const value = mode.trim().toUpperCase()
  const labels: Record<string, string> = {
    CASH: 'Cash',
    CHEQUE: 'Cheque',
    ONLINE: 'Online',
    POS: 'POS',
    UPI: 'UPI',
    ADVANCE_BOOKING: 'Advance Booking',
    PARTIAL_PAYMENT: 'Partial Payment',
  }
  return labels[value] ?? (value ? value.replace(/_/g, ' ') : 'Not recorded')
}

const receiptNumberCollator = new Intl.Collator(undefined, { numeric: true })

function receiptSort(a: string, b: string): number {
  return receiptNumberCollator.compare(a, b)
}

export async function getDashboardIncome(request: Request, response: Response) {
  const { fromDate, toDate, mode, userId } = request.query
  if (
    !isDateKey(fromDate) ||
    !isDateKey(toDate) ||
    fromDate > toDate
  ) {
    response.status(400).json({ error: 'Valid report dates are required.' })
    return
  }

  const sessionUser = getSessionUser(response)
  const isAdmin = sessionUser.roles.includes('ADMIN')
  const selectedUser =
    isAdmin && typeof userId === 'string' && userId !== '' && userId !== 'all'
      ? userId
      : undefined
  const selectedMode =
    typeof mode === 'string' && mode !== '' && mode !== 'all'
      ? mode.toUpperCase()
      : 'all'

  const [nitya, shashwatha, donation, miscellaneous, coupons, sales, hall, users] = await Promise.all([
    listNityaSevaBookings(),
    listShashwathaSevaBookings(),
    listDonationBookings(),
    listMiscellaneousReceipts(),
    listCouponTransactions(),
    listSalesTransactions(),
    listHallBookings(),
    isAdmin ? listUsers() : Promise.resolve([]),
  ])

  type TransactionRecord = {
    module: ModuleKey
    receiptNumber: string
    createdAt: string
    mode: string
    amount: number
    createdByUserId?: string
  }

  const records: TransactionRecord[] = []
  nitya
    .filter((booking) => (booking as typeof booking & { status?: string }).status !== 'CANCELLED')
    .forEach((booking) => records.push({
    module: 'nitya',
    receiptNumber: booking.receiptNumber,
    createdAt: booking.createdAt,
    mode: booking.payment.mode,
    amount: booking.payment.amountReceivedRupees,
    createdByUserId: booking.createdByUserId,
  }))
  shashwatha
    .filter((booking) => (booking as typeof booking & { status?: string }).status !== 'CANCELLED')
    .forEach((booking) => records.push({
    module: 'shashwatha',
    receiptNumber: booking.receiptNumber,
    createdAt: booking.createdAt,
    mode: booking.payment.mode,
    amount: booking.payment.amountReceivedRupees,
    createdByUserId: booking.createdByUserId,
  }))
  donation
    .filter((booking) => (booking as typeof booking & { status?: string }).status !== 'CANCELLED')
    .forEach((booking) => records.push({
    module: 'donation',
    receiptNumber: booking.receiptNumber,
    createdAt: booking.createdAt,
    mode: booking.payment.mode,
    amount: booking.payment.amountReceivedRupees,
    createdByUserId: booking.createdByUserId,
  }))
  miscellaneous
    .filter((receipt) => (receipt as typeof receipt & { status?: string }).status !== 'CANCELLED')
    .forEach((receipt) => records.push({
    module: 'miscellaneous',
    receiptNumber: receipt.receiptNumber,
    createdAt: receipt.createdAt,
    mode: receipt.payment.mode,
    amount: receipt.payment.amountReceivedRupees,
    createdByUserId: receipt.createdByUserId,
  }))
  coupons
    .filter((transaction) => transaction.status !== 'CANCELLED')
    .forEach((transaction) => records.push({
      module: 'coupons',
      receiptNumber: transaction.receiptNumber,
      createdAt: transaction.createdAt,
      mode: transaction.paymentMethod,
      amount: transaction.totalAmountRupees,
      createdByUserId: transaction.createdByUserId,
    }))
  sales
    .filter((transaction) => transaction.status !== 'CANCELLED')
    .forEach((transaction) => records.push({
      module: 'sales',
      receiptNumber: transaction.receiptNumber,
      createdAt: transaction.createdAt,
      mode: transaction.paymentMethod,
      amount: transaction.totalAmountRupees,
      createdByUserId: transaction.createdByUserId,
    }))
  hall
    .filter((booking) => (booking as typeof booking & { status?: string }).status !== 'CANCELLED')
    .forEach((booking) => records.push({
      module: 'hall',
      receiptNumber: booking.receiptNumber,
      createdAt: booking.createdAt,
      mode: booking.paymentMode,
      amount: booking.amountPaidRupees,
      createdByUserId: booking.createdByUserId,
    }))

  const filtered = records.filter((record) => {
    const date = templeDateKey(record.createdAt)
    if (!date || date < fromDate || date > toDate) return false
    if (isAdmin) {
      if (selectedUser) {
        if (record.createdByUserId !== selectedUser) return false
      }
    } else if (record.createdByUserId !== sessionUser.id) {
      return false
    }
    if (selectedMode !== 'all') {
      const key = modeKey(record.mode)
      if (key.toUpperCase() !== selectedMode) return false
    }
    return true
  })

  const moduleLabels: Record<ModuleKey, string> = {
    nitya: 'Nitya Seva',
    shashwatha: 'Shashwatha Seva',
    donation: 'Donation',
    miscellaneous: 'Miscellaneous',
    coupons: 'Coupons',
    sales: 'Sales',
    hall: 'Hall Booking',
  }
  const moduleOrder: ModuleKey[] = ['nitya', 'shashwatha', 'donation', 'miscellaneous', 'coupons', 'sales', 'hall']
  const rows = moduleOrder.map((module) => {
    const moduleRecords = filtered.filter((record) => record.module === module)
    const totals = emptyTotals()
    const receipts = moduleRecords.map((record) => record.receiptNumber).sort(receiptSort)
    moduleRecords.forEach((record) => {
      const key = modeKey(record.mode)
      if (key) totals[key] += record.amount
      totals.amount += record.amount
    })
    return {
      module,
      name: moduleLabels[module],
      receiptCount: moduleRecords.length,
      receiptFrom: receipts[0] ?? '—',
      receiptTo: receipts.at(-1) ?? '—',
      ...totals,
    }
  })

  const grandTotal = rows.reduce((total, row) => {
    total.cash += row.cash
    total.cheque += row.cheque
    total.online += row.online
    total.pos += row.pos
    total.upi += row.upi
    total.other += row.other
    total.amount += row.amount
    return total
  }, emptyTotals())

  const userNames = new Map(users.map((user) => [user.id, user.name]))
  const details = [...filtered]
    .sort((left, right) =>
      left.createdAt.localeCompare(right.createdAt) ||
      receiptSort(left.receiptNumber, right.receiptNumber),
    )
    .map((record) => ({
      module: record.module,
      moduleName: moduleLabels[record.module],
      receiptNumber: record.receiptNumber,
      createdAt: record.createdAt,
      paymentMode: paymentModeLabel(record.mode),
      amount: record.amount,
      enteredBy: record.createdByUserId
        ? userNames.get(record.createdByUserId) ??
          (record.createdByUserId === sessionUser.id ? sessionUser.name : 'Unknown user')
        : 'Not recorded',
    }))

  response.json({
    isAdmin,
    staffUserId: isAdmin ? null : sessionUser.id,
    users: isAdmin
      ? users.map((user) => ({ id: user.id, name: user.name }))
      : [],
    rows,
    grandTotal,
    details,
  })
}
