'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Download, RotateCcw, Search } from 'lucide-react'
import { getBanks } from '@/services/banks'
import { getCouponTransactions } from '@/services/coupons'
import { getDonationBookings } from '@/services/donationBookings'
import { getHallBookings } from '@/services/hallBookings'
import { getMiscellaneousReceipts } from '@/services/miscellaneousReceipts'
import { getNityaSevaBookingsForReport } from '@/services/nityaSevaBooking'
import { getSalesTransactions } from '@/services/sales'
import { getShashwathaSevaBookingsForReport } from '@/services/shashwathaSevaBooking'
import type { Bank } from '@/types/bank'
import type { CouponTransaction } from '@/types/couponTransaction'
import type { DonationBooking } from '@/types/donationBooking'
import type { HallBooking } from '@/types/hallBooking'
import type { MiscellaneousReceipt } from '@/types/miscellaneousReceipt'
import type { NityaSevaBooking } from '@/types/nityaSevaBooking'
import type { SalesTransaction } from '@/types/sales'
import type { ShashwathaSevaBooking } from '@/types/shashwathaSevaBooking'
import { formatRupees } from '@/utils/currency'
import { downloadReportWorkbook, reportExcelDate } from '@/utils/sevaReportExcel'

type PaymentModeTotal = 'CASH' | 'CHEQUE' | 'ONLINE' | 'POS' | 'UPI' | 'OTHER'

type BankCollectionRow = {
  id: string
  bankKey: string
  bankId?: string
  bankName: string
  receiptNumber: string
  createdAt: string
  module: string
  paymentMode: string
  amountReceived: number
  status: 'ACTIVE' | 'CANCELLED'
  cancellationReason?: string
}

type BankSummaryRow = {
  bankKey: string
  bankName: string
  receiptCount: number
  total: number
  modes: Record<PaymentModeTotal, number>
}

type ReportFilters = {
  fromDate: string
  toDate: string
  bankKey: string
  paymentMode: string
  module: string
  search: string
}

const paymentModeTotals: PaymentModeTotal[] = ['CASH', 'CHEQUE', 'ONLINE', 'POS', 'UPI', 'OTHER']

function templeDateKey(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).formatToParts(date)
  const part = (type: string) => parts.find((datePart) => datePart.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function formatReceiptDate(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeZone: 'Asia/Kolkata',
  }).format(date)
}

function paymentModeLabel(value: string): string {
  const normalized = value.trim().toUpperCase()
  switch (normalized) {
    case 'CASH':
      return 'Cash'
    case 'CHEQUE':
      return 'Cheque'
    case 'ONLINE':
      return 'Online'
    case 'POS':
      return 'POS'
    case 'UPI':
      return 'UPI'
    default:
      return normalized.replace(/_/g, ' ') || 'Other'
  }
}

function paymentModeTotalKey(value: string): PaymentModeTotal {
  const normalized = value.trim().toUpperCase()
  switch (normalized) {
    case 'CASH':
    case 'CHEQUE':
    case 'ONLINE':
    case 'POS':
    case 'UPI':
      return normalized
    default:
      return 'OTHER'
  }
}

function bankCollectionRow(
  id: string,
  bankId: string | null | undefined,
  bankName: string | null | undefined,
  receiptNumber: string,
  createdAt: string,
  module: string,
  paymentMode: string,
  amountReceived: number,
  status: string | undefined,
  cancellationReason?: string,
): BankCollectionRow | null {
  const resolvedBankId = bankId || undefined
  const resolvedBankName = bankName?.trim() ?? ''
  if ((!resolvedBankId && !resolvedBankName) || amountReceived <= 0) return null

  return {
    id,
    bankKey: resolvedBankId ? `id:${resolvedBankId}` : `name:${resolvedBankName}`,
    ...(resolvedBankId ? { bankId: resolvedBankId } : {}),
    bankName: resolvedBankName,
    receiptNumber,
    createdAt,
    module,
    paymentMode: paymentMode.trim().toUpperCase(),
    amountReceived,
    status: status === 'CANCELLED' ? 'CANCELLED' : 'ACTIVE',
    cancellationReason,
  }
}

function bankDisplayName(row: BankCollectionRow, banksById: Map<string, string>): string {
  return row.bankName || (row.bankId ? banksById.get(row.bankId) : undefined) || 'Bank no longer in master'
}

function createBankRows(
  banks: Bank[],
  nityaBookings: NityaSevaBooking[],
  shashwathaBookings: ShashwathaSevaBooking[],
  donations: DonationBooking[],
  miscellaneous: MiscellaneousReceipt[],
  coupons: CouponTransaction[],
  halls: HallBooking[],
  sales: SalesTransaction[],
): BankCollectionRow[] {
  const rows = [
    ...nityaBookings.map((booking) => bankCollectionRow(
      `nitya:${booking.id}`, booking.payment.bankId, booking.payment.bankName,
      booking.receiptNumber, booking.createdAt, 'Nitya Seva', booking.payment.mode,
      booking.payment.amountReceivedRupees, booking.status, booking.cancellationReason,
    )),
    ...shashwathaBookings.map((booking) => bankCollectionRow(
      `shashwatha:${booking.id}`, booking.payment.bankId, booking.payment.bankName,
      booking.receiptNumber, booking.createdAt, 'Shashwatha Seva', booking.payment.mode,
      booking.payment.amountReceivedRupees, booking.status, booking.cancellationReason,
    )),
    ...donations.map((booking) => bankCollectionRow(
      `donation:${booking.id}`, booking.payment.bankId, booking.payment.bankName,
      booking.receiptNumber, booking.createdAt, 'Donation', booking.payment.mode,
      booking.payment.amountReceivedRupees, booking.status, booking.cancellationReason,
    )),
    ...miscellaneous.map((receipt) => bankCollectionRow(
      `miscellaneous:${receipt.id}`, receipt.payment.bankId, receipt.payment.bankName,
      receipt.receiptNumber, receipt.createdAt, 'Miscellaneous', receipt.payment.mode,
      receipt.payment.amountReceivedRupees, receipt.status, receipt.cancellationReason,
    )),
    ...coupons.map((transaction) => bankCollectionRow(
      `coupons:${transaction.id}`, transaction.bankId, '',
      transaction.receiptNumber, transaction.createdAt, 'Coupons',
      transaction.paymentMethod, transaction.totalAmountRupees, transaction.status,
      transaction.cancellationReason,
    )),
    ...halls.map((booking) => bankCollectionRow(
      `hall:${booking.id}`, booking.bankId, booking.bankName,
      booking.receiptNumber, booking.createdAt, 'Hall Booking', booking.paymentMode,
      booking.amountPaidRupees, booking.status, booking.cancellationReason,
    )),
    ...sales.map((transaction) => bankCollectionRow(
      `sales:${transaction.id}`, transaction.bankId, transaction.bankName,
      transaction.receiptNumber, transaction.createdAt, 'Sales / Photo Sales',
      transaction.paymentMethod, transaction.totalAmountRupees, transaction.status,
      transaction.cancellationReason,
    )),
  ].filter((row): row is BankCollectionRow => row !== null)

  const banksById = new Map(
    banks.map((bank) => [bank.id, `${bank.bankName} – ${bank.branch}`]),
  )
  return rows
    .map((row) => ({ ...row, bankName: bankDisplayName(row, banksById) }))
    .sort((left, right) =>
      right.createdAt.localeCompare(left.createdAt) ||
      left.receiptNumber.localeCompare(right.receiptNumber),
    )
}

function emptyModeTotals(): Record<PaymentModeTotal, number> {
  return { CASH: 0, CHEQUE: 0, ONLINE: 0, POS: 0, UPI: 0, OTHER: 0 }
}

function excelBankSheetName(bankName: string, usedNames: Set<string>): string {
  const baseName = bankName.replace(/[\[\]:*?/\\]/g, '').replace(/^'+|'+$/g, '').trim() || 'Bank'
  let name = baseName.slice(0, 31)
  let suffix = 2
  while (usedNames.has(name.toLocaleLowerCase())) {
    const ending = ` (${suffix})`
    name = `${baseName.slice(0, 31 - ending.length)}${ending}`
    suffix += 1
  }
  usedNames.add(name.toLocaleLowerCase())
  return name
}

export default function BankCollectionsReport() {
  const [today] = useState(() => templeDateKey(new Date().toISOString()))
  const [fromDate, setFromDate] = useState(today)
  const [toDate, setToDate] = useState(today)
  const [bankKey, setBankKey] = useState('all')
  const [paymentMode, setPaymentMode] = useState('all')
  const [module, setModule] = useState('all')
  const [search, setSearch] = useState('')
  const [applied, setApplied] = useState<ReportFilters>({
    fromDate: today,
    toDate: today,
    bankKey: 'all',
    paymentMode: 'all',
    module: 'all',
    search: '',
  })
  const [rows, setRows] = useState<BankCollectionRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all([
      getBanks(false),
      getNityaSevaBookingsForReport(),
      getShashwathaSevaBookingsForReport(),
      getDonationBookings(),
      getMiscellaneousReceipts(),
      getCouponTransactions(),
      getHallBookings(),
      getSalesTransactions(),
    ])
      .then(([banks, nitya, shashwatha, donations, miscellaneous, coupons, halls, sales]) => {
        if (!active) return
        setRows(createBankRows(
          banks, nitya, shashwatha, donations, miscellaneous, coupons, halls, sales,
        ))
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(requestError instanceof Error
            ? requestError.message
            : 'Unable to load bank collection records.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const bankOptions = useMemo(() => {
    const options = new Map<string, string>()
    rows.forEach((row) => options.set(row.bankKey, row.bankName))
    return [...options.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((left, right) => left.label.localeCompare(right.label))
  }, [rows])

  const moduleOptions = useMemo(
    () => [...new Set(rows.map((row) => row.module))].sort((left, right) => left.localeCompare(right)),
    [rows],
  )

  const paymentModeOptions = useMemo(
    () => [...new Set(rows.map((row) => row.paymentMode))]
      .sort((left, right) => paymentModeLabel(left).localeCompare(paymentModeLabel(right))),
    [rows],
  )

  const filteredRows = useMemo(() => {
    const normalizedSearch = applied.search.trim().toLocaleLowerCase()
    return rows.filter((row) => {
      const date = templeDateKey(row.createdAt)
      if (!date || date < applied.fromDate || date > applied.toDate) return false
      if (applied.bankKey !== 'all' && row.bankKey !== applied.bankKey) return false
      if (applied.paymentMode !== 'all' && row.paymentMode !== applied.paymentMode) return false
      if (applied.module !== 'all' && row.module !== applied.module) return false
      if (normalizedSearch) {
        const searchable = [
          row.bankName, row.receiptNumber, row.module, row.paymentMode, row.cancellationReason ?? '',
        ].join(' ').toLocaleLowerCase()
        if (!searchable.includes(normalizedSearch)) return false
      }
      return true
    })
  }, [applied, rows])

  const activeRows = useMemo(
    () => filteredRows.filter((row) => row.status !== 'CANCELLED'),
    [filteredRows],
  )

  const bankSummary = useMemo(() => {
    const totals = new Map<string, BankSummaryRow>()
    activeRows.forEach((row) => {
      let summary = totals.get(row.bankKey)
      if (!summary) {
        summary = {
          bankKey: row.bankKey,
          bankName: row.bankName,
          receiptCount: 0,
          total: 0,
          modes: emptyModeTotals(),
        }
        totals.set(row.bankKey, summary)
      }
      summary.receiptCount += 1
      summary.total += row.amountReceived
      summary.modes[paymentModeTotalKey(row.paymentMode)] += row.amountReceived
    })
    return [...totals.values()].sort((left, right) => left.bankName.localeCompare(right.bankName))
  }, [activeRows])

  const totalReceived = activeRows.reduce((total, row) => total + row.amountReceived, 0)

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!fromDate || !toDate) {
      setError('Select both dates to generate the report.')
      return
    }
    if (toDate < fromDate) {
      setError('To Date cannot be earlier than From Date.')
      return
    }
    setError('')
    setApplied({ fromDate, toDate, bankKey, paymentMode, module, search })
  }

  function clearFilters() {
    setFromDate(today)
    setToDate(today)
    setBankKey('all')
    setPaymentMode('all')
    setModule('all')
    setSearch('')
    setError('')
    setApplied({
      fromDate: today,
      toDate: today,
      bankKey: 'all',
      paymentMode: 'all',
      module: 'all',
      search: '',
    })
  }

  async function exportExcel() {
    if (filteredRows.length === 0) return
    setExporting(true)
    try {
      const detailHeadings = [
        'Receipt Date', 'Bank', 'Module', 'Receipt Number', 'Payment Method',
        'Amount Received (Rs.)', 'Status', 'Cancellation Reason',
      ]
      const detailWidths = [18, 30, 24, 23, 20, 22, 16, 36]
      const toDetailRow = (row: BankCollectionRow) => [
        reportExcelDate(row.createdAt),
        row.bankName,
        row.module,
        row.receiptNumber,
        paymentModeLabel(row.paymentMode),
        row.amountReceived,
        row.status,
        row.cancellationReason ?? '',
      ]
      const mainReport = {
        sheetName: 'Bank Collections',
        headings: detailHeadings,
        widths: detailWidths,
        rows: filteredRows.map(toDetailRow),
        currencyColumns: [5],
        totalColumn: 5,
        total: totalReceived,
      }
      const additionalSheets = []

      if (applied.bankKey === 'all') {
        const rowsByBank = new Map<string, BankCollectionRow[]>()
        filteredRows.forEach((row) => {
          const bankRows = rowsByBank.get(row.bankKey) ?? []
          bankRows.push(row)
          rowsByBank.set(row.bankKey, bankRows)
        })
        const bankGroups = [...rowsByBank.values()]
          .sort((left, right) => left[0].bankName.localeCompare(right[0].bankName))
        const summaries = bankGroups.map((bankRows) => {
          const activeBankRows = bankRows.filter((row) => row.status !== 'CANCELLED')
          const modes = emptyModeTotals()
          activeBankRows.forEach((row) => {
            modes[paymentModeTotalKey(row.paymentMode)] += row.amountReceived
          })
          return {
            bankName: bankRows[0].bankName,
            receiptCount: activeBankRows.length,
            cancelledCount: bankRows.length - activeBankRows.length,
            total: activeBankRows.reduce((total, row) => total + row.amountReceived, 0),
            modes,
            rows: bankRows,
          }
        })
        const activeCount = summaries.reduce((total, summary) => total + summary.receiptCount, 0)
        const cancelledCount = summaries.reduce((total, summary) => total + summary.cancelledCount, 0)
        const modeTotals = paymentModeTotals.map((mode) =>
          summaries.reduce((total, summary) => total + summary.modes[mode], 0),
        )
        const summaryTotals = {
          1: activeCount,
          2: cancelledCount,
          3: modeTotals[0],
          4: modeTotals[1],
          5: modeTotals[2],
          6: modeTotals[3],
          7: modeTotals[4],
          8: modeTotals[5],
          9: totalReceived,
        }
        additionalSheets.push({
          sheetName: 'Bank Summary',
          headings: [
            'Bank', 'Non-cancelled Receipts', 'Cancelled Receipts',
            'Cash (Rs.)', 'Cheque (Rs.)', 'Online (Rs.)', 'POS (Rs.)',
            'UPI (Rs.)', 'Other (Rs.)', 'Total Received (Rs.)',
          ],
          widths: [34, 24, 20, 18, 18, 18, 18, 18, 18, 23],
          rows: summaries.map((summary) => [
            summary.bankName, summary.receiptCount, summary.cancelledCount,
            ...paymentModeTotals.map((mode) => summary.modes[mode]), summary.total,
          ]),
          currencyColumns: [3, 4, 5, 6, 7, 8, 9],
          totalColumn: 9,
          total: totalReceived,
          totals: summaryTotals,
        })

        const usedSheetNames = new Set(['bank collections', 'bank summary'])
        summaries.forEach((summary) => {
          const activeBankRows = summary.rows.filter((row) => row.status !== 'CANCELLED')
          const modes = summary.modes
          additionalSheets.push({
            sheetName: excelBankSheetName(summary.bankName, usedSheetNames),
            headings: detailHeadings,
            widths: detailWidths,
            rows: summary.rows.map(toDetailRow),
            currencyColumns: [5],
            totalColumn: 5,
            total: summary.total,
            summaryRows: [
              { label: 'Report Period — From', value: reportExcelDate(applied.fromDate) },
              { label: 'Report Period — To', value: reportExcelDate(applied.toDate) },
              { label: 'Bank Account', value: summary.bankName },
              { label: 'Payment Method Filter', value: applied.paymentMode === 'all' ? 'All Methods' : paymentModeLabel(applied.paymentMode) },
              { label: 'Module Filter', value: applied.module === 'all' ? 'All Modules' : applied.module },
              ...(applied.search.trim() ? [{ label: 'Search Filter', value: applied.search.trim() }] : []),
              { label: 'Non-cancelled Receipts', value: activeBankRows.length },
              { label: 'Cancelled Receipts', value: summary.cancelledCount },
              ...paymentModeTotals.map((mode) => ({
                label: `${paymentModeLabel(mode)} Received`,
                value: modes[mode],
                currency: true,
              })),
              { label: 'Total Received', value: summary.total, currency: true },
            ],
          })
        })
      }

      await downloadReportWorkbook(
        mainReport,
        `bank-collections-${applied.fromDate}-to-${applied.toDate}.xlsx`,
        additionalSheets,
      )
    } catch (exportError) {
      setError(exportError instanceof Error
        ? `Unable to export Bank Collections report: ${exportError.message}`
        : 'Unable to export Bank Collections report.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <main className="page coupon-report-page">
      <div className="coupon-report-heading">
        <div>
          <span className="settings-eyebrow">REPORTS</span>
          <h1>Bank Collections</h1>
          <p>
            Review receipt collections by bank, payment method, and module. Totals use amounts recorded on receipts;
            cancelled receipts remain visible in the details but are excluded from totals.
          </p>
        </div>
      </div>

      <form className="coupon-report-filter-panel" onSubmit={applyFilters}>
        <div className="coupon-report-filter-grid">
          <label className="coupon-report-filter">
            <span>From Date <b aria-hidden="true">*</b></span>
            <input
              type="date"
              value={fromDate}
              required
              onChange={(event) => setFromDate(event.currentTarget.value)}
            />
          </label>
          <label className="coupon-report-filter">
            <span>To Date <b aria-hidden="true">*</b></span>
            <input
              type="date"
              value={toDate}
              min={fromDate || undefined}
              required
              onChange={(event) => setToDate(event.currentTarget.value)}
            />
          </label>
          <label className="coupon-report-filter">
            <span>Bank</span>
            <select value={bankKey} onChange={(event) => setBankKey(event.currentTarget.value)}>
              <option value="all">All Banks</option>
              {bankOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <label className="coupon-report-filter">
            <span>Payment Method</span>
            <select value={paymentMode} onChange={(event) => setPaymentMode(event.currentTarget.value)}>
              <option value="all">All Methods</option>
              {paymentModeOptions.map((option) => (
                <option key={option} value={option}>{paymentModeLabel(option)}</option>
              ))}
            </select>
          </label>
          <label className="coupon-report-filter">
            <span>Module</span>
            <select value={module} onChange={(event) => setModule(event.currentTarget.value)}>
              <option value="all">All Modules</option>
              {moduleOptions.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </label>
          <label className="coupon-report-filter">
            <span>Search</span>
            <input
              type="search"
              value={search}
              placeholder="Receipt, bank or module"
              onChange={(event) => setSearch(event.currentTarget.value)}
            />
          </label>
        </div>
        {error && <p className="coupon-report-error" role="alert">{error}</p>}
        <div className="coupon-report-filter-actions">
          <button className="settings-primary-button" type="submit" disabled={loading}>
            <Search size={15} /> Search
          </button>
          <button className="secondary-button" type="button" onClick={clearFilters}>
            <RotateCcw size={14} /> Clear
          </button>
          <button
            className="settings-primary-button"
            type="button"
            onClick={() => void exportExcel()}
            disabled={loading || exporting || filteredRows.length === 0}
          >
            <Download size={15} /> {exporting ? 'Exporting…' : 'Excel'}
          </button>
        </div>
      </form>

      <section className="coupon-report-summary" aria-label="Bank collection totals">
        <div>
          <span>Bank Accounts</span>
          <strong>{bankSummary.length}</strong>
        </div>
        <div>
          <span>Non-cancelled Receipts</span>
          <strong>{activeRows.length}</strong>
        </div>
        <div className="coupon-report-summary-total">
          <span>Amount Received</span>
          <strong>{formatRupees(totalReceived)}</strong>
        </div>
      </section>

      <section className="coupon-report-data-panel">
        <div className="coupon-report-table-heading">
          <div>
            <h2>Bank-wise Summary</h2>
            <p>{bankSummary.length} bank account{bankSummary.length === 1 ? '' : 's'} with recorded collections</p>
          </div>
        </div>
        <div className="coupon-report-table-wrap">
          <table className="coupon-report-table">
            <thead>
              <tr>
                <th scope="col">Bank</th>
                <th scope="col">Receipts</th>
                <th scope="col">Cash</th>
                <th scope="col">Cheque</th>
                <th scope="col">Online</th>
                <th scope="col">POS</th>
                <th scope="col">UPI</th>
                <th scope="col">Other</th>
                <th scope="col">Total Received</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} className="coupon-report-empty">Loading bank collections...</td></tr>
              ) : bankSummary.length === 0 ? (
                <tr><td colSpan={9} className="coupon-report-empty">No bank-linked receipts found for these filters.</td></tr>
              ) : (
                <>
                  {bankSummary.map((summary) => (
                    <tr key={summary.bankKey}>
                      <td>{summary.bankName}</td>
                      <td>{summary.receiptCount}</td>
                      <td>{formatRupees(summary.modes.CASH)}</td>
                      <td>{formatRupees(summary.modes.CHEQUE)}</td>
                      <td>{formatRupees(summary.modes.ONLINE)}</td>
                      <td>{formatRupees(summary.modes.POS)}</td>
                      <td>{formatRupees(summary.modes.UPI)}</td>
                      <td>{formatRupees(summary.modes.OTHER)}</td>
                      <td className="coupon-report-amount">{formatRupees(summary.total)}</td>
                    </tr>
                  ))}
                  <tr className="bank-collections-total-row">
                    <td>GRAND TOTAL</td>
                    <td>{bankSummary.reduce((total, summary) => total + summary.receiptCount, 0)}</td>
                    {paymentModeTotals.map((mode) => (
                      <td key={mode}>
                        {formatRupees(bankSummary.reduce((total, summary) => total + summary.modes[mode], 0))}
                      </td>
                    ))}
                    <td className="coupon-report-amount">{formatRupees(totalReceived)}</td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="coupon-report-data-panel">
        <div className="coupon-report-table-heading">
          <div>
            <h2>Receipt Details</h2>
            <p>
              {filteredRows.length} receipt{filteredRows.length === 1 ? '' : 's'} in the selected range
            </p>
          </div>
        </div>
        <div className="coupon-report-table-wrap">
          <table className="coupon-report-table">
            <thead>
              <tr>
                <th scope="col">Receipt Date</th>
                <th scope="col">Bank</th>
                <th scope="col">Module</th>
                <th scope="col">Receipt Number</th>
                <th scope="col">Payment Method</th>
                <th scope="col">Amount Received</th>
                <th scope="col">Status</th>
                <th scope="col">Cancellation Reason</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} className="coupon-report-empty">Loading bank-linked receipts...</td></tr>
              ) : filteredRows.length === 0 ? (
                <tr><td colSpan={8} className="coupon-report-empty">No bank-linked receipts found for these filters.</td></tr>
              ) : filteredRows.map((row) => (
                <tr key={row.id} className={row.status === 'CANCELLED' ? 'receipt-row-cancelled' : undefined}>
                  <td>{formatReceiptDate(row.createdAt)}</td>
                  <td>{row.bankName}</td>
                  <td>{row.module}</td>
                  <td className="coupon-report-bill-number">{row.receiptNumber}</td>
                  <td>{paymentModeLabel(row.paymentMode)}</td>
                  <td className="coupon-report-amount">{formatRupees(row.amountReceived)}</td>
                  <td>{row.status}</td>
                  <td>{row.cancellationReason || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  )
}
