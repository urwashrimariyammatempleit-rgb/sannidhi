'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Download, Printer, Search } from 'lucide-react'
import { getCouponTransactions } from '@/services/coupons'
import { getDonationBookings } from '@/services/donationBookings'
import { getMiscellaneousReceipts } from '@/services/miscellaneousReceipts'
import { getNityaSevaBookingsForReport } from '@/services/nityaSevaBooking'
import { getShashwathaSevaBookingsForReport } from '@/services/shashwathaSevaBooking'
import { getUsers } from '@/services/auth'
import type { CouponTransaction } from '@/types/couponTransaction'
import type { DonationBooking } from '@/types/donationBooking'
import type { MiscellaneousReceipt } from '@/types/miscellaneousReceipt'
import type { NityaSevaBooking } from '@/types/nityaSevaBooking'
import type { ShashwathaSevaBooking } from '@/types/shashwathaSevaBooking'
import type { StaffUser } from '@/types/user'
import { formatRupees } from '@/utils/currency'
import { downloadReportWorkbook } from '@/utils/sevaReportExcel'

type Category = 'total' | 'nitya' | 'shashwatha' | 'miscellaneous' | 'donation' | 'coupons'

type ModeTotals = {
  cash: number
  cheque: number
  online: number
  pos: number
  upi: number
  amount: number
}

type CollectionRow = ModeTotals & {
  key: string
  category: Exclude<Category, 'total'>
  name: string
  receipts: string[]
  receiptFrom: string
  receiptTo: string
}

type CollectionTransaction = {
  category: Exclude<Category, 'total'>
  createdAt: string
  receiptNumber: string
  mode: string
  amount: number
  items: Array<{ name: string; amount: number }>
  creatorId?: string
  creatorName?: string
}

const categoryNames: Record<Exclude<Category, 'total'>, string> = {
  nitya: 'Nitya Seva',
  shashwatha: 'Shashwatha Seva',
  miscellaneous: 'Miscellaneous',
  donation: 'Donation',
  coupons: 'Coupons',
}

const consolidatedCategoryOrder: Exclude<Category, 'total'>[] = [
  'coupons',
  'donation',
  'miscellaneous',
  'nitya',
  'shashwatha',
]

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

function normalizeMode(mode: string): keyof Omit<ModeTotals, 'amount'> | '' {
  const value = mode.trim().toUpperCase()
  if (value === 'CASH') return 'cash'
  if (value === 'CHEQUE') return 'cheque'
  if (value === 'ONLINE') return 'online'
  if (value === 'POS') return 'pos'
  if (value === 'UPI') return 'upi'
  return ''
}

const receiptNumberCollator = new Intl.Collator(undefined, { numeric: true })

function receiptSort(a: string, b: string): number {
  return receiptNumberCollator.compare(a, b)
}

function emptyTotals(): ModeTotals {
  return { cash: 0, cheque: 0, online: 0, pos: 0, upi: 0, amount: 0 }
}

function nityaTransactions(bookings: NityaSevaBooking[]): CollectionTransaction[] {
  return bookings.filter((booking) => booking.status !== 'CANCELLED').map((booking) => ({
    category: 'nitya',
    createdAt: booking.createdAt,
    receiptNumber: booking.receiptNumber,
    mode: booking.payment.mode,
    amount: booking.payment.amountReceivedRupees,
    items: booking.items.map((item) => ({
      name: item.sevaName,
      amount: item.totalAmountRupees,
    })),
  }))
}

function shashwathaTransactions(
  bookings: ShashwathaSevaBooking[],
): CollectionTransaction[] {
  return bookings.filter((booking) => booking.status !== 'CANCELLED').map((booking) => ({
    category: 'shashwatha',
    createdAt: booking.createdAt,
    receiptNumber: booking.receiptNumber,
    mode: booking.payment.mode,
    amount: booking.payment.amountReceivedRupees,
    items: booking.items.map((item) => ({
      name: item.sevaName,
      amount: item.totalAmountRupees,
    })),
  }))
}

function miscellaneousTransactions(
  receipts: MiscellaneousReceipt[],
): CollectionTransaction[] {
  return receipts.filter((receipt) => receipt.status !== 'CANCELLED').map((receipt) => ({
    category: 'miscellaneous',
    createdAt: receipt.createdAt,
    receiptNumber: receipt.receiptNumber,
    mode: receipt.payment.mode,
    amount: receipt.payment.amountReceivedRupees,
    items: receipt.items.map((item) => ({
      name: item.itemName,
      amount: item.amountRupees,
    })),
  }))
}

function donationTransactions(bookings: DonationBooking[]): CollectionTransaction[] {
  return bookings.filter((booking) => booking.status !== 'CANCELLED').map((booking) => ({
    category: 'donation',
    createdAt: booking.createdAt,
    receiptNumber: booking.receiptNumber,
    mode: booking.payment.mode,
    amount: booking.payment.amountReceivedRupees,
    items: booking.items.map((item) => ({
      name: item.donationType,
      amount: item.totalAmountRupees,
    })),
  }))
}

function couponTransactions(transactions: CouponTransaction[]): CollectionTransaction[] {
  return transactions
    .filter((transaction) => transaction.status !== 'CANCELLED')
    .map((transaction) => ({
      category: 'coupons',
      createdAt: transaction.createdAt,
      receiptNumber: transaction.receiptNumber,
      mode: transaction.paymentMethod,
      amount: transaction.totalAmountRupees,
      items: transaction.items.map((item) => ({
        name: item.couponName,
        amount: item.totalRupees,
      })),
    }))
}

export default function TotalIncomeReport({
  category = 'total',
}: {
  category?: Category
}) {
  const [today] = useState(() => templeDateKey(new Date().toISOString()))
  const [fromDate, setFromDate] = useState(today)
  const [toDate, setToDate] = useState(today)
  const [mode, setMode] = useState('all')
  const [userId, setUserId] = useState('all')
  const [appliedFrom, setAppliedFrom] = useState(today)
  const [appliedTo, setAppliedTo] = useState(today)
  const [appliedMode, setAppliedMode] = useState('all')
  const [appliedUser, setAppliedUser] = useState('all')
  const [transactions, setTransactions] = useState<CollectionTransaction[]>([])
  const [users, setUsers] = useState<StaffUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([
      getNityaSevaBookingsForReport(),
      getShashwathaSevaBookingsForReport(),
      getMiscellaneousReceipts(),
      getDonationBookings(),
      getCouponTransactions(),
      getUsers().catch(() => []),
    ])
      .then(
        ([nitya, shashwatha, miscellaneous, donation, coupons, staffUsers]) => {
          if (!active) return
          setTransactions([
            ...nityaTransactions(nitya),
            ...shashwathaTransactions(shashwatha),
            ...miscellaneousTransactions(miscellaneous),
            ...donationTransactions(donation),
            ...couponTransactions(coupons),
          ])
          setUsers(staffUsers)
          setLoading(false)
        },
      )
      .catch((requestError: unknown) => {
        if (!active) return
        setError(requestError instanceof Error ? requestError.message : 'Unable to load report transactions.')
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const rows = useMemo(() => {
    const categorySet =
      category === 'total'
        ? consolidatedCategoryOrder
        : ([category] as Exclude<Category, 'total'>[])
    const grouped = new Map<string, CollectionRow>(
      categorySet.map((categoryKey) => [
        categoryKey,
        {
          key: categoryKey,
          category: categoryKey,
          name: categoryNames[categoryKey],
          receipts: [],
          receiptFrom: '',
          receiptTo: '',
          ...emptyTotals(),
        },
      ]),
    )

    for (const transaction of transactions) {
      if (category !== 'total' && transaction.category !== category) continue
      const date = templeDateKey(transaction.createdAt)
      if (!date || date < appliedFrom || date > appliedTo) continue
      if (appliedUser !== 'all') {
        if (!transaction.creatorId && !transaction.creatorName) continue
        if (
          transaction.creatorId !== appliedUser &&
          transaction.creatorName !== users.find((user) => user.id === appliedUser)?.name
        ) {
          continue
        }
      }

      const modeKey = normalizeMode(transaction.mode)
      if (appliedMode !== 'all' && modeKey !== appliedMode.toLowerCase()) continue
      if (!modeKey) continue

      const existing = grouped.get(transaction.category)
      if (!existing) continue
      existing[modeKey] += transaction.amount
      existing.amount += transaction.amount
      if (!existing.receipts.includes(transaction.receiptNumber)) {
        existing.receipts.push(transaction.receiptNumber)
      }
    }

    return categorySet.map((categoryKey) => {
      const row = grouped.get(categoryKey) as CollectionRow
      const receipts = [...row.receipts].sort(receiptSort)
      return {
        ...row,
        receiptFrom: receipts[0] ?? '—',
        receiptTo: receipts.at(-1) ?? '—',
      }
    })
  }, [appliedFrom, appliedTo, appliedMode, appliedUser, category, transactions, users])

  const totals = useMemo(() => {
    const result = emptyTotals()
    for (const row of rows) {
      result.cash += row.cash
      result.cheque += row.cheque
      result.online += row.online
      result.pos += row.pos
      result.upi += row.upi
      result.amount += row.amount
    }
    return result
  }, [rows])

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!fromDate || !toDate) return
    if (toDate < fromDate) return
    setAppliedFrom(fromDate)
    setAppliedTo(toDate)
    setAppliedMode(mode)
    setAppliedUser(userId)
  }

  async function exportExcel() {
    const headings = [
      'Seva Name',
      'Receipt No From',
      'Receipt No To',
      'Cash (Rs.)',
      'Cheque (Rs.)',
      'Online (Rs.)',
      'POS (Rs.)',
      'UPI (Rs.)',
      'Amount (Rs.)',
    ]
    try {
      await downloadReportWorkbook({
        sheetName: 'Total Income',
        headings,
        widths: [28, 20, 20, 18, 18, 18, 18, 18, 18],
        rows: rows.map((row) => [
          categoryNames[row.category],
          row.receiptFrom,
          row.receiptTo,
          row.cash,
          row.cheque,
          row.online,
          row.pos,
          row.upi,
          row.amount,
        ]),
        currencyColumns: [3, 4, 5, 6, 7, 8],
        totalColumn: 8,
        total: totals.amount,
        totals: {
          3: totals.cash,
          4: totals.cheque,
          5: totals.online,
          6: totals.pos,
          7: totals.upi,
        },
      }, `total-income-${appliedFrom}-to-${appliedTo}.xlsx`)
    } catch (exportError) {
      setError(exportError instanceof Error ? `Unable to export report: ${exportError.message}` : 'Unable to export report.')
    }
  }

  const title = category === 'total'
    ? 'Total Income Report'
    : `${categoryNames[category]} Report`

  return (
    <main className="total-income-report">
      <div className="total-income-heading">
        <div>
          <span className="settings-eyebrow">REPORTS</span>
          <h1>{title}</h1>
        </div>
        <div className="income-expense-toggle" aria-label="Income type">
          <button className="active" type="button">Income</button>
          <button type="button" disabled title="Expense transactions are not available">Expense</button>
        </div>
      </div>

      <form className="total-income-filters" onSubmit={applyFilters}>
        <label>
          <span>From Date</span>
          <input type="date" value={fromDate} required onChange={(event) => setFromDate(event.target.value)} />
        </label>
        <label>
          <span>To Date</span>
          <input type="date" value={toDate} min={fromDate} required onChange={(event) => setToDate(event.target.value)} />
        </label>
        <label>
          <span>Mode</span>
          <select value={mode} onChange={(event) => setMode(event.target.value)}>
            <option value="all">All Modes</option>
            <option value="cash">Cash</option>
            <option value="cheque">Cheque</option>
            <option value="online">Online</option>
            <option value="pos">POS</option>
            <option value="upi">UPI</option>
          </select>
        </label>
        <label>
          <span>User</span>
          <select value={userId} onChange={(event) => setUserId(event.target.value)}>
            <option value="all">All Users</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>{user.name}</option>
            ))}
          </select>
        </label>
        <button className="settings-primary-button" type="submit" disabled={loading}>
          <Search size={15} /> Search
        </button>
      </form>

      {error ? <p className="coupon-report-error" role="alert">{error}</p> : null}

      <section className="total-income-table-panel">
        <div className="total-income-table-wrap">
          <table className="total-income-table">
            <thead>
              <tr>
                <th>Module Name</th>
                <th>Receipt No From</th>
                <th>Receipt No To</th>
                <th>Cash (Rs.)</th>
                <th>Cheque (Rs.)</th>
                <th>Online (Rs.)</th>
                <th>POS (Rs.)</th>
                <th>UPI (Rs.)</th>
                <th>Amount (Rs.)</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} className="total-income-empty">Loading transactions...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={9} className="total-income-empty">No transactions found for the selected filters.</td></tr>
              ) : rows.map((row) => (
                <tr key={row.key}>
                  <td>{categoryNames[row.category]}</td>
                  <td>{row.receiptFrom}</td>
                  <td>{row.receiptTo}</td>
                  <td>{formatRupees(row.cash)}</td>
                  <td>{formatRupees(row.cheque)}</td>
                  <td>{formatRupees(row.online)}</td>
                  <td>{formatRupees(row.pos)}</td>
                  <td>{formatRupees(row.upi)}</td>
                  <td>{formatRupees(row.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>GRAND TOTAL</td>
                <td>{formatRupees(totals.cash)}</td>
                <td>{formatRupees(totals.cheque)}</td>
                <td>{formatRupees(totals.online)}</td>
                <td>{formatRupees(totals.pos)}</td>
                <td>{formatRupees(totals.upi)}</td>
                <td>{formatRupees(totals.amount)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <div className="total-income-actions">
        <button type="button" className="settings-secondary-button" onClick={() => window.print()}>
          <Printer size={15} /> Print
        </button>
        <button type="button" className="settings-primary-button" onClick={exportExcel} disabled={loading || rows.length === 0}>
          <Download size={15} /> Excel
        </button>
      </div>
    </main>
  )
}
