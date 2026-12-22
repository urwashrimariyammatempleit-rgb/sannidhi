'use client'

import { useMemo, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import {
  ArrowDown,
  ArrowUp,
  CircleX,
  Download,
  Eye,
  FileText,
  Printer,
  RotateCcw,
  Search,
  X,
} from 'lucide-react'
import CouponThermalReceipt from '@/components/CouponThermalReceipt'
import { useCoupons } from '@/hooks/useCoupons'
import { getCouponTransactions } from '@/services/coupons'
import { cancelReceipt } from '@/services/receiptCancellation'
import type { CouponTransaction } from '@/types/couponTransaction'
import { formatRupees } from '@/utils/currency'
import { downloadReportWorkbook, reportExcelDate } from '@/utils/sevaReportExcel'
import { printThermalReceipt } from '@/utils/thermalPrint'

type ReportFilters = {
  fromDate: string
  toDate: string
  couponId: string
}

type SortField = 'date' | 'amount'
type SortDirection = 'asc' | 'desc'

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
    parts.find((valuePart) => valuePart.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function formatTransactionDate(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(date)
}

function formatReportDate(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`)
  if (!Number.isFinite(date.getTime())) return value
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(date)
}

function transactionQuantity(transaction: CouponTransaction): number {
  return transaction.items.reduce((quantity, item) => quantity + item.quantity, 0)
}

function transactionSearchText(transaction: CouponTransaction): string {
  return [
    transaction.receiptNumber,
    transaction.paymentMethod,
    transaction.totalAmountRupees.toString(),
    ...transaction.items.flatMap((item) => [
      item.couponName,
      item.unitPriceRupees.toString(),
      item.totalRupees.toString(),
      item.quantity.toString(),
      ...(item.couponNumbers ?? []),
    ]),
  ]
    .join(' ')
    .toLocaleLowerCase()
}

export default function CouponsReport() {
  const { coupons, loading: couponsLoading, error: couponsError } = useCoupons(false)
  const [defaultDate] = useState(() => templeDateKey(new Date().toISOString()))
  const [fromDate, setFromDate] = useState(defaultDate)
  const [toDate, setToDate] = useState(defaultDate)
  const [couponId, setCouponId] = useState('all')
  const [appliedFilters, setAppliedFilters] = useState<ReportFilters | null>(null)
  const [transactions, setTransactions] = useState<CouponTransaction[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [searchText, setSearchText] = useState('')
  const [sortField, setSortField] = useState<SortField>('date')
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [viewReceipt, setViewReceipt] = useState<CouponTransaction | null>(null)
  const [printReceipt, setPrintReceipt] = useState<CouponTransaction | null>(null)
  const [cancellingTransactionId, setCancellingTransactionId] = useState<string | null>(null)
  const cancellationInFlight = useRef(false)
  const reportRequestId = useRef(0)

  const filteredTransactions = useMemo(() => {
    if (!transactions || !appliedFilters) return []

    const from = appliedFilters.fromDate
    const to = appliedFilters.toDate
    const couponFilter = appliedFilters.couponId
    const search = searchText.trim().toLocaleLowerCase()
    const filtered = transactions.filter((transaction) => {
      const date = templeDateKey(transaction.createdAt)
      const matchesDate = date !== '' && date >= from && date <= to
      const matchesCoupon =
        couponFilter === 'all' ||
        transaction.items.some((item) => item.couponId === couponFilter)
      return (
        matchesDate &&
        matchesCoupon &&
        (search === '' || transactionSearchText(transaction).includes(search))
      )
    })

    return filtered.sort((left, right) => {
      const comparison =
        sortField === 'date'
          ? left.createdAt.localeCompare(right.createdAt)
          : left.totalAmountRupees - right.totalAmountRupees
      return sortDirection === 'asc' ? comparison : -comparison
    })
  }, [appliedFilters, searchText, sortDirection, sortField, transactions])

  const activeTransactions = filteredTransactions.filter(
    (transaction) => transaction.status !== 'CANCELLED',
  )
  const totalQuantity = activeTransactions.reduce(
    (total, transaction) => total + transactionQuantity(transaction),
    0,
  )
  const totalAmount = activeTransactions.reduce(
    (total, transaction) => total + transaction.totalAmountRupees,
    0,
  )
  const cashTotal = activeTransactions
    .filter((transaction) => transaction.paymentMethod === 'cash')
    .reduce((total, transaction) => total + transaction.totalAmountRupees, 0)
  const upiTotal = activeTransactions
    .filter((transaction) => transaction.paymentMethod === 'upi')
    .reduce((total, transaction) => total + transaction.totalAmountRupees, 0)

  const pageCount = Math.max(1, Math.ceil(filteredTransactions.length / pageSize))
  const visibleTransactions = filteredTransactions.slice((page - 1) * pageSize, page * pageSize)
  const firstEntry = filteredTransactions.length === 0 ? 0 : (page - 1) * pageSize + 1
  const lastEntry = Math.min(page * pageSize, filteredTransactions.length)

  function printReport() {
    document.body.classList.add('coupons-report-printing')
    try {
      window.print()
    } finally {
      document.body.classList.remove('coupons-report-printing')
    }
  }

  async function generateReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!fromDate || !toDate) {
      setError('Select both dates to generate the report.')
      return
    }
    if (toDate < fromDate) {
      setError('To Date cannot be earlier than From Date.')
      return
    }

    setLoading(true)
    setError('')
    setTransactions(null)
    setAppliedFilters(null)
    setPage(1)
    const requestId = ++reportRequestId.current
    try {
      const loadedTransactions = await getCouponTransactions()
      if (requestId !== reportRequestId.current) return
      setTransactions(loadedTransactions)
      setAppliedFilters({ fromDate, toDate, couponId })
    } catch (requestError) {
      if (requestId !== reportRequestId.current) return
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to load coupon transactions.',
      )
    } finally {
      if (requestId === reportRequestId.current) setLoading(false)
    }
  }

  function clearReport() {
    reportRequestId.current += 1
    setLoading(false)
    setFromDate('')
    setToDate('')
    setCouponId('all')
    setAppliedFilters(null)
    setTransactions(null)
    setSearchText('')
    setSortField('date')
    setSortDirection('desc')
    setPage(1)
    setError('')
  }

  function changeSort(field: SortField) {
    if (sortField === field) {
      setSortDirection((direction) => (direction === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDirection(field === 'date' ? 'desc' : 'asc')
    }
    setPage(1)
  }

  function printTransaction(transaction: CouponTransaction) {
    flushSync(() => setPrintReceipt(transaction))
    const receiptElement = document.querySelector<HTMLElement>(
      '.coupon-receipt-print-container .coupon-receipt-print',
    )
    printThermalReceipt(receiptElement)
  }

  async function exportExcel() {
    const filters = appliedFilters
    if (!filters) return
    const activeTransactions = filteredTransactions.filter(
      (transaction) => transaction.status !== 'CANCELLED',
    )
    try {
      await downloadReportWorkbook({
        sheetName: 'Coupons',
        headings: [
          'Coupon Bill No.', 'Deity Name', 'Item Details', 'Coupon Quantity',
          'Amount (Rs.)', 'Payment', 'Cash (Rs.)', 'UPI (Rs.)', 'Added By',
          'Receipt Date', 'Status', 'Cancellation Reason', 'Cancellation Date',
        ],
        widths: [23, 20, 52, 18, 18, 16, 18, 18, 20, 22, 16, 32, 22],
        rows: filteredTransactions.map((transaction) => [
          transaction.receiptNumber,
          'Not recorded',
          transaction.items.map((item) =>
            `${item.couponName}: ${item.quantity} × ${item.unitPriceRupees}` +
            (item.couponNumbers?.length ? ` (No. ${item.couponNumbers.join(', ')})` : ''),
          ).join('; '),
          transactionQuantity(transaction),
          transaction.totalAmountRupees,
          transaction.paymentMethod.toUpperCase(),
          transaction.paymentMethod === 'cash' ? transaction.totalAmountRupees : 0,
          transaction.paymentMethod === 'upi' ? transaction.totalAmountRupees : 0,
          'Unassigned',
          reportExcelDate(transaction.createdAt),
          transaction.status,
          transaction.cancellationReason ?? '',
          transaction.cancelledAt ? reportExcelDate(transaction.cancelledAt) : '',
        ]),
        currencyColumns: [4, 6, 7],
        totalColumn: 4,
        total: totalAmount,
        totals: {
          3: totalQuantity,
          6: activeTransactions
            .filter((transaction) => transaction.paymentMethod === 'cash')
            .reduce((total, transaction) => total + transaction.totalAmountRupees, 0),
          7: activeTransactions
            .filter((transaction) => transaction.paymentMethod === 'upi')
            .reduce((total, transaction) => total + transaction.totalAmountRupees, 0),
        },
      }, `coupon-report-${filters.fromDate}-to-${filters.toDate}.xlsx`)
    } catch (exportError) {
      setError(exportError instanceof Error
        ? `Unable to export coupon report: ${exportError.message}`
        : 'Unable to export coupon report.')
    }
  }

  async function cancelTransaction(transaction: CouponTransaction) {
    if (transaction.status === 'CANCELLED' || cancellationInFlight.current) return
    if (!window.confirm('Are you sure you want to cancel this receipt? This action will mark the receipt as cancelled.')) return
    const reason = window.prompt('Cancellation reason (optional):', '') ?? ''

    cancellationInFlight.current = true
    setCancellingTransactionId(transaction.id)
    setError('')
    try {
      await cancelReceipt('coupons', transaction.id, reason)
      const cancelledTransaction = {
        ...transaction,
        status: 'CANCELLED' as const,
        cancelledAt: new Date().toISOString(),
        cancellationReason: reason,
      }
      setTransactions((current) =>
        current?.map((item) =>
          item.id === cancelledTransaction.id ? cancelledTransaction : item,
        ) ?? current,
      )
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to cancel coupon bill.',
      )
    } finally {
      cancellationInFlight.current = false
      setCancellingTransactionId(null)
    }
  }

  return (
    <main className="page coupon-report-page coupons-report-page">
      <div className="coupon-report-heading">
        <div>
          <span className="settings-eyebrow">REPORTS</span>
          <h1>Coupons Report</h1>
          <p>Review coupon bills, quantities, and payment collections.</p>
        </div>
      </div>

      <form className="coupon-report-filter-panel" onSubmit={generateReport}>
        <div className="coupon-report-filter-grid">
          <label className="coupon-report-filter">
            <span>From Date <b aria-hidden="true">*</b></span>
            <input
              type="date"
              value={fromDate}
              required
              onChange={(event) => {
                setFromDate(event.currentTarget.value)
                setError('')
              }}
            />
          </label>

          <label className="coupon-report-filter">
            <span>To Date <b aria-hidden="true">*</b></span>
            <input
              type="date"
              value={toDate}
              min={fromDate || undefined}
              required
              onChange={(event) => {
                setToDate(event.currentTarget.value)
                setError('')
              }}
            />
          </label>

          <label className="coupon-report-filter">
            <span>User</span>
            <select value="all" disabled aria-describedby="coupon-report-user-note">
              <option value="all">All</option>
            </select>
            <small id="coupon-report-user-note">
              Staff filtering is unavailable until authentication is configured.
            </small>
          </label>

          <label className="coupon-report-filter">
            <span>Coupon Item</span>
            <select
              value={couponId}
              disabled={couponsLoading}
              onChange={(event) => setCouponId(event.currentTarget.value)}
            >
              <option value="all">All</option>
              {coupons.map((coupon) => (
                <option key={coupon.id} value={coupon.id}>
                  {coupon.nameKn}
                </option>
              ))}
            </select>
            {couponsError && <small className="coupon-report-inline-error">{couponsError}</small>}
          </label>
        </div>

        {error && <p className="coupon-report-error" role="alert">{error}</p>}

        <div className="coupon-report-filter-actions">
          <button
            className="settings-primary-button"
            type="submit"
            disabled={loading || !fromDate || !toDate}
          >
            <Search size={15} />
            {loading ? 'Generating…' : 'Search'}
          </button>
          <button className="secondary-button" type="button" onClick={clearReport}>
            <RotateCcw size={14} />
            Clear
          </button>
          {transactions !== null && appliedFilters && (
            <>
              <button
                className="secondary-button"
                type="button"
                onClick={printReport}
                disabled={loading}
              >
                <FileText size={15} />
                Print / Save PDF
              </button>
              <button
                className="settings-primary-button"
                type="button"
                onClick={() => void exportExcel()}
                disabled={loading || filteredTransactions.length === 0}
              >
                <Download size={15} />
                Excel
              </button>
            </>
          )}
        </div>
      </form>

      {transactions !== null && appliedFilters && (
        <>
          <section className="coupon-report-data-panel">
            <div className="coupon-report-table-heading">
              <div>
                <h2>Coupon Bills</h2>
                <p>
                  {filteredTransactions.length} bill
                  {filteredTransactions.length === 1 ? '' : 's'} in the selected range
                </p>
              </div>
              <label className="coupon-report-search">
                <Search size={15} aria-hidden="true" />
                <input
                  type="search"
                  placeholder="Search report records"
                  aria-label="Search report records"
                  value={searchText}
                  onChange={(event) => {
                    setSearchText(event.currentTarget.value)
                    setPage(1)
                  }}
                />
              </label>
            </div>

            {filteredTransactions.length === 0 ? (
              <div className="coupon-report-empty" role="status">
                <strong>No records found</strong>
                <span>No coupon bills match the selected dates and filters.</span>
              </div>
            ) : (
              <>
                <div className="coupon-report-table-wrap">
                  <table className="coupon-report-table">
                    <thead>
                      <tr>
                        <th scope="col">Coupon Bill No</th>
                        <th scope="col">Deity Name</th>
                        <th scope="col">Item Details</th>
                        <th scope="col">Coupon Quantity</th>
                        <th scope="col" aria-sort={sortField === 'amount' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}>
                          <button type="button" onClick={() => changeSort('amount')}>
                            Amount (Rs.)
                            {sortField === 'amount' &&
                              (sortDirection === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
                          </button>
                        </th>
                        <th scope="col">Added By</th>
                        <th scope="col" aria-sort={sortField === 'date' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}>
                          <button type="button" onClick={() => changeSort('date')}>
                            Date
                            {sortField === 'date' &&
                              (sortDirection === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
                          </button>
                        </th>
                        <th scope="col">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleTransactions.map((transaction) => (
                        <tr
                          key={transaction.id}
                          className={transaction.status === 'CANCELLED' ? 'receipt-row-cancelled' : undefined}
                        >
                          <td className="coupon-report-bill-number">
                            <div className="coupon-report-bill-cell">
                              <span>{transaction.receiptNumber}</span>
                              {transaction.status === 'CANCELLED' && (
                                <span className="coupon-report-cancelled-status">CANCELLED</span>
                              )}
                            </div>
                          </td>
                          <td>Not recorded</td>
                          <td>
                            <div className="coupon-report-item-list">
                              {transaction.items.map((item) => (
                                <div className="coupon-report-item" key={item.couponId}>
                                  <strong dir="auto">{item.couponName}</strong>
                                  {item.couponNumbers && item.couponNumbers.length > 0 ? (
                                    <small>{item.couponNumbers.join(', ')}</small>
                                  ) : (
                                    <small>Coupon numbers not recorded</small>
                                  )}
                                </div>
                              ))}
                            </div>
                          </td>
                          <td>{transactionQuantity(transaction)}</td>
                          <td className="coupon-report-amount">
                            {formatRupees(transaction.totalAmountRupees)}
                          </td>
                          <td>Unassigned</td>
                          <td>{formatTransactionDate(transaction.createdAt)}</td>
                          <td>
                            <div className="coupon-report-row-actions">
                              <button
                                className="coupon-report-action coupon-report-view-action"
                                type="button"
                                aria-label="View Receipt"
                                title="View Receipt"
                                onClick={() => setViewReceipt(transaction)}
                              >
                                <Eye size={14} />
                              </button>
                              <button
                                className="coupon-report-action coupon-report-print-action"
                                type="button"
                                aria-label="Print Receipt"
                                title="Print Receipt"
                                onClick={() => printTransaction(transaction)}
                              >
                                <Printer size={14} />
                              </button>
                              <button
                                className="coupon-report-action coupon-report-cancel-action"
                                type="button"
                                aria-label="Cancel Bill"
                                title="Cancel Bill"
                                disabled={
                                  transaction.status === 'CANCELLED' ||
                                  cancellingTransactionId === transaction.id
                                }
                                onClick={() => void cancelTransaction(transaction)}
                              >
                                <CircleX size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="coupon-report-pagination">
                  <span>
                    Showing {firstEntry}–{lastEntry} of {filteredTransactions.length}
                  </span>
                  <label>
                    Entries per page
                    <select
                      value={pageSize}
                      onChange={(event) => {
                        setPageSize(Number(event.currentTarget.value))
                        setPage(1)
                      }}
                    >
                      {[25, 50, 100].map((size) => (
                        <option key={size} value={size}>{size}</option>
                      ))}
                    </select>
                  </label>
                  <div className="coupon-report-page-controls">
                    <button
                      type="button"
                      aria-label="Previous page"
                      disabled={page <= 1}
                      onClick={() => setPage((current) => Math.max(1, current - 1))}
                    >
                      ‹
                    </button>
                    <span>Page {page} of {pageCount}</span>
                    <button
                      type="button"
                      aria-label="Next page"
                      disabled={page >= pageCount}
                      onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
                    >
                      ›
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>

          <section className="coupon-report-summary" aria-label="Payment summary">
            <div>
              <span>Total Quantity</span>
              <strong>{totalQuantity.toLocaleString('en-IN')}</strong>
            </div>
            <div>
              <span>Cash</span>
              <strong>{formatRupees(cashTotal)}</strong>
            </div>
            <div>
              <span>UPI</span>
              <strong>{formatRupees(upiTotal)}</strong>
            </div>
            <div className="coupon-report-summary-total">
              <span>Total Amount</span>
              <strong>{formatRupees(totalAmount)}</strong>
            </div>
          </section>

          <div className="coupons-report-print-container" aria-hidden="true">
            <article className="coupons-report-print-document">
              <header className="coupons-report-print-heading">
                <p className="coupons-report-print-temple">ಶ್ರೀ ಮಾರಿಯಮ್ಮ ದೇವಸ್ಥಾನ · Sri Mariyamma Temple</p>
                <h1>Coupons Report</h1>
                <p>
                  Receipt Date: {formatReportDate(appliedFilters.fromDate)} - {formatReportDate(appliedFilters.toDate)}
                </p>
                <p>
                  Coupon Item: {appliedFilters.couponId === 'all'
                    ? 'All'
                    : coupons.find((coupon) => coupon.id === appliedFilters.couponId)?.nameKn ?? 'Selected item'}
                </p>
                <p>Cancelled bills remain listed; totals exclude cancelled bills.</p>
              </header>

              <section className="coupons-report-print-summary" aria-label="Coupon totals">
                <div><span>Active Bills</span><strong>{activeTransactions.length}</strong></div>
                <div><span>Cancelled Bills</span><strong>{filteredTransactions.length - activeTransactions.length}</strong></div>
                <div><span>Coupon Quantity</span><strong>{totalQuantity.toLocaleString('en-IN')}</strong></div>
                <div><span>Cash</span><strong>{formatRupees(cashTotal)}</strong></div>
                <div><span>UPI</span><strong>{formatRupees(upiTotal)}</strong></div>
                <div><span>Total Amount</span><strong>{formatRupees(totalAmount)}</strong></div>
              </section>

              <table className="coupons-report-print-table">
                <thead>
                  <tr>
                    <th>Coupon Bill No.</th>
                    <th>Deity</th>
                    <th>Coupon Items / Numbers</th>
                    <th>Qty</th>
                    <th>Amount (Rs.)</th>
                    <th>Payment Method</th>
                    <th>Added By</th>
                    <th>Receipt Date</th>
                    <th>Status</th>
                    <th>Cancellation Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTransactions.length === 0 ? (
                    <tr><td colSpan={10} className="coupons-report-print-empty">No coupon bills found for these filters.</td></tr>
                  ) : filteredTransactions.map((transaction) => (
                    <tr key={transaction.id}>
                      <td>{transaction.receiptNumber}</td>
                      <td>Not recorded</td>
                      <td>
                        {transaction.items.map((item) => (
                          <div key={item.couponId}>
                            <strong dir="auto">{item.couponName}</strong>
                            {' × '}{item.quantity}
                            {' @ '}{formatRupees(item.unitPriceRupees)}
                            {item.couponNumbers?.length
                              ? <small> · No. {item.couponNumbers.join(', ')}</small>
                              : null}
                          </div>
                        ))}
                      </td>
                      <td>{transactionQuantity(transaction)}</td>
                      <td>{formatRupees(transaction.totalAmountRupees)}</td>
                      <td>{transaction.paymentMethod.toUpperCase()}</td>
                      <td>Unassigned</td>
                      <td>{formatTransactionDate(transaction.createdAt)}</td>
                      <td>{transaction.status}</td>
                      <td>{transaction.cancellationReason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3}>GRAND TOTAL</td>
                    <td>{totalQuantity.toLocaleString('en-IN')}</td>
                    <td>{formatRupees(totalAmount)}</td>
                    <td colSpan={5}>Active bills only</td>
                  </tr>
                </tfoot>
              </table>
            </article>
          </div>
        </>
      )}

      {printReceipt && (
        <div className="coupon-receipt-print-container" aria-hidden="true">
          <CouponThermalReceipt transaction={printReceipt} />
        </div>
      )}

      {viewReceipt && (
        <div
          className="coupon-report-receipt-backdrop"
        >
          <section
            className="coupon-report-receipt-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="coupon-report-receipt-title"
          >
            <header>
              <div>
                <h2 id="coupon-report-receipt-title">Coupon Receipt</h2>
                <p>{viewReceipt.receiptNumber}</p>
              </div>
              <button
                type="button"
                aria-label="Close receipt"
                onClick={() => setViewReceipt(null)}
              >
                <X size={18} />
              </button>
            </header>
            <CouponThermalReceipt transaction={viewReceipt} />
          </section>
        </div>
      )}
    </main>
  )
}
