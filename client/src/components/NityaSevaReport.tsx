'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import {
  Download,
  Eye,
  FileText,
  Printer,
  RotateCcw,
  Search,
  X,
  XCircle,
} from 'lucide-react'
import NityaSevaReceipt from '@/components/NityaSevaReceipt'
import { getDeities } from '@/services/deities'
import {
  getNityaSevaBookingReportSummary,
  getNityaSevaBookingsForReport,
  type NityaSevaBookingPaymentSummary,
} from '@/services/nityaSevaBooking'
import { getNityaSevas } from '@/services/nityaSevas'
import type { Deity } from '@/types/deity'
import type { NityaSeva } from '@/types/nityaSeva'
import type {
  NityaSevaBooking,
  StoredNityaSevaPaymentMode,
} from '@/types/nityaSevaBooking'
import { formatRupees } from '@/utils/currency'
import {
  downloadReportWorkbook,
  nityaSevaReportHeadings,
  nityaSevaReportWidths,
  reportExcelDate,
  sevaItemNames,
  sevaItemTokenNumbers,
} from '@/utils/sevaReportExcel'
import { cancelReceipt } from '@/services/receiptCancellation'

type ReportFilters = {
  fromDate: string
  toDate: string
  deityId: string
  nityaSevaId: string
}

type PaymentSummaryResult =
  | { key: string; summary: NityaSevaBookingPaymentSummary }
  | { key: string; error: string }

const pageSizes = [10, 25, 50, 100]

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

function formatReceiptDate(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(date)
}

function paymentModeLabel(mode: StoredNityaSevaPaymentMode): string {
  switch (mode) {
    case 'CASH':
      return 'Cash'
    case 'CHEQUE':
      return 'Cheque'
    case 'UPI':
      return 'UPI'
    case 'ONLINE':
      return 'Online'
    case 'POS':
      return 'POS'
    case 'ADVANCE_BOOKING':
      return 'Advance Booking'
    case 'PARTIAL_PAYMENT':
      return 'Partial Payment'
  }
}

function paymentTypeWithBank(payment: NityaSevaBooking['payment']): string {
  const label = paymentModeLabel(payment.mode)
  return payment.bankName ? `${label} (${payment.bankName})` : label
}

function reportSearchText(booking: NityaSevaBooking): string {
  return [
    booking.receiptNumber,
    `${booking.sevedar.firstName} ${booking.sevedar.lastName}`,
    paymentModeLabel(booking.payment.mode),
    (booking as NityaSevaBooking & { status?: string }).status === 'CANCELLED'
      ? 0
      : booking.totalAmountRupees,
    booking.payment.amountReceivedRupees,
    formatReceiptDate(booking.createdAt),
    ...booking.items.flatMap((item) => [
      item.deityName,
      item.sevaName,
      item.tokenPrefix,
    ]),
  ]
    .join(' ')
    .toLocaleLowerCase()
}

export default function NityaSevaReport() {
  const [today] = useState(() => templeDateKey(new Date().toISOString()))
  const [fromDate, setFromDate] = useState(today)
  const [toDate, setToDate] = useState(today)
  const [deityId, setDeityId] = useState('all')
  const [nityaSevaId, setNityaSevaId] = useState('all')
  const [appliedFilters, setAppliedFilters] = useState<ReportFilters | null>(null)
  const [bookings, setBookings] = useState<NityaSevaBooking[] | null>(null)
  const [paymentSummaryResult, setPaymentSummaryResult] =
    useState<PaymentSummaryResult | null>(null)
  const [deities, setDeities] = useState<Deity[]>([])
  const [nityaSevas, setNityaSevas] = useState<NityaSeva[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [exportError, setExportError] = useState('')
  const [exporting, setExporting] = useState(false)
  const [filterError, setFilterError] = useState('')
  const [searchText, setSearchText] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [viewReceipt, setViewReceipt] = useState<NityaSevaBooking | null>(null)
  const [printReceipt, setPrintReceipt] = useState<NityaSevaBooking | null>(null)
  const [cancellingId, setCancellingId] = useState<string | null>(null)

  const availableSevas = useMemo(
    () => deityId === 'all'
      ? nityaSevas
      : nityaSevas.filter((seva) => seva.deityId === deityId),
    [deityId, nityaSevas],
  )

  useEffect(() => {
    let isCurrent = true
    Promise.all([getNityaSevaBookingsForReport(), getDeities(), getNityaSevas()])
      .then(([loadedBookings, loadedDeities, loadedNityaSevas]) => {
        if (!isCurrent) return
        setBookings(loadedBookings)
        setDeities(loadedDeities)
        setNityaSevas(loadedNityaSevas)
        setAppliedFilters({
          fromDate: today,
          toDate: today,
          deityId: 'all',
          nityaSevaId: 'all',
        })
      })
      .catch((requestError: unknown) => {
        if (!isCurrent) return
        setLoadError(
          requestError instanceof Error
            ? requestError.message
            : 'Unable to load Nitya Seva report data.',
        )
      })
      .finally(() => {
        if (isCurrent) setLoading(false)
      })

    return () => {
      isCurrent = false
    }
  }, [today])

  useEffect(() => {
    if (!appliedFilters) return

    const summaryFilters = { ...appliedFilters, search: searchText }
    const key = JSON.stringify(summaryFilters)
    let isCurrent = true
    const timeoutId = window.setTimeout(() => {
      getNityaSevaBookingReportSummary(summaryFilters)
        .then((summary) => {
          if (isCurrent) setPaymentSummaryResult({ key, summary })
        })
        .catch((requestError: unknown) => {
          if (!isCurrent) return
          setPaymentSummaryResult({
            key,
            error:
              requestError instanceof Error
                ? requestError.message
                : 'Unable to load payment summary.',
          })
        })
    }, 250)

    return () => {
      isCurrent = false
      window.clearTimeout(timeoutId)
    }
  }, [appliedFilters, searchText])

  const paymentSummaryKey = appliedFilters
    ? JSON.stringify({ ...appliedFilters, search: searchText })
    : ''
  const currentPaymentSummary = paymentSummaryResult?.key === paymentSummaryKey
    ? paymentSummaryResult
    : null
  const paymentSummary =
    currentPaymentSummary && 'summary' in currentPaymentSummary
      ? currentPaymentSummary.summary
      : null
  const summaryLoading = Boolean(appliedFilters) && currentPaymentSummary === null
  const summaryError =
    currentPaymentSummary && 'error' in currentPaymentSummary
      ? currentPaymentSummary.error
      : ''

  const filteredBookings = useMemo(() => {
    if (!bookings || !appliedFilters) return []
    const search = searchText.trim().toLocaleLowerCase()

    return bookings
      .filter((booking) => {
        const date = templeDateKey(booking.createdAt)
        const matchesMasterFilters = booking.items.some((item) =>
          (appliedFilters.deityId === 'all' || item.deityId === appliedFilters.deityId) &&
          (appliedFilters.nityaSevaId === 'all' ||
            item.nityaSevaId === appliedFilters.nityaSevaId),
        )
        return (
          date !== '' &&
          date >= appliedFilters.fromDate &&
          date <= appliedFilters.toDate &&
          matchesMasterFilters &&
          (search === '' || reportSearchText(booking).includes(search))
        )
      })
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
  }, [appliedFilters, bookings, searchText])

  const pageCount = Math.max(1, Math.ceil(filteredBookings.length / pageSize))
  const visibleBookings = filteredBookings.slice((page - 1) * pageSize, page * pageSize)
  const firstEntry = filteredBookings.length === 0 ? 0 : (page - 1) * pageSize + 1
  const lastEntry = Math.min(page * pageSize, filteredBookings.length)
  const reportFromDate = appliedFilters?.fromDate ?? fromDate
  const reportToDate = appliedFilters?.toDate ?? toDate

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!fromDate || !toDate) {
      setFilterError('Select both dates to generate the report.')
      return
    }
    if (toDate < fromDate) {
      setFilterError('To Date cannot be earlier than From Date.')
      return
    }
    setFilterError('')
    setAppliedFilters({ fromDate, toDate, deityId, nityaSevaId })
    setPage(1)
  }

  function clearFilters() {
    setFromDate(today)
    setToDate(today)
    setDeityId('all')
    setNityaSevaId('all')
    setAppliedFilters({ fromDate: today, toDate: today, deityId: 'all', nityaSevaId: 'all' })
    setSearchText('')
    setPage(1)
    setFilterError('')
  }

  async function exportExcel() {
    setExportError('')
    setExporting(true)
    try {
      await downloadReportWorkbook({
        sheetName: 'Nitya Seva',
        headings: nityaSevaReportHeadings,
        widths: nityaSevaReportWidths,
        rows: filteredBookings.map((booking) => [
          booking.receiptNumber,
          reportExcelDate(booking.createdAt),
          sevaItemTokenNumbers(booking),
          `${booking.sevedar.firstName} ${booking.sevedar.lastName}`.trim(),
          booking.sevedar.primaryMobile,
          sevaItemNames(booking, 'sevaName'),
          sevaItemNames(booking, 'deityName'),
          paymentTypeWithBank(booking.payment),
          booking.totalAmountRupees,
          booking.status ?? 'ACTIVE',
          booking.cancellationReason ?? '',
          booking.cancelledAt ? reportExcelDate(booking.cancelledAt) : '',
        ]),
        currencyColumns: [8],
        totalColumn: 8,
        total: filteredBookings.reduce((sum, booking) =>
          sum + (booking.status === 'CANCELLED' ? 0 : Math.round(booking.totalAmountRupees * 100)), 0) / 100,
      }, `nitya-seva-report-${reportFromDate}-to-${reportToDate}.xlsx`)
    } catch (error) {
      setExportError(error instanceof Error ? `Unable to export report: ${error.message}` : 'Unable to export report.')
    } finally {
      setExporting(false)
    }
  }

  function printReport() {
    document.body.classList.add('nitya-seva-report-printing')
    try {
      window.print()
    } finally {
      document.body.classList.remove('nitya-seva-report-printing')
    }
  }

  async function cancelBooking(booking: NityaSevaBooking) {
    if ((booking as NityaSevaBooking & { status?: string }).status === 'CANCELLED') return
    if (!window.confirm('Are you sure you want to cancel this receipt? This action will mark the receipt as cancelled.')) return
    const reason = window.prompt('Cancellation reason (optional):', '') ?? ''
    setCancellingId(booking.id)
    try {
      await cancelReceipt('nitya', booking.id, reason)
      setBookings((current) =>
        current?.map((record) =>
          record.id === booking.id
            ? ({
                ...record,
                status: 'CANCELLED',
                cancellationReason: reason,
                cancelledAt: new Date().toISOString(),
              } as NityaSevaBooking)
            : record,
        ) ?? null,
      )
    } catch (requestError) {
      setLoadError(requestError instanceof Error ? requestError.message : 'Unable to cancel receipt.')
    } finally {
      setCancellingId(null)
    }
  }

  function printBookingReceipt(booking: NityaSevaBooking) {
    flushSync(() => setPrintReceipt(booking))
    document.body.classList.add('nitya-seva-receipt-printing')
    window.setTimeout(() => {
      try {
        window.print()
      } finally {
        document.body.classList.remove('nitya-seva-receipt-printing')
      }
    }, 100)
  }

  const summaryItems = [
    ['Cash', paymentSummary?.cash],
    ['UPI', paymentSummary?.upi],
    ['Cheque', paymentSummary?.cheque],
    ['Other', paymentSummary?.other],
    ['Total Amount', paymentSummary?.total],
  ] as const
  const displaySummaryAmount = (amount: number | undefined) =>
    paymentSummary
      ? formatRupees(amount ?? 0)
      : summaryLoading
        ? 'Loading…'
        : '—'

  return (
    <main className="page coupon-report-page nitya-seva-report-page">
      <div className="coupon-report-heading">
        <div>
          <span className="settings-eyebrow">REPORTS</span>
          <h1>Nitya Seva Report</h1>
          <p>Review Nitya Seva receipts and payment collections.</p>
        </div>
      </div>

      <form className="coupon-report-filter-panel" onSubmit={applyFilters}>
        <div className="coupon-report-filter-grid nitya-seva-report-filter-grid">
          <label className="coupon-report-filter">
            <span>From Date <b aria-hidden="true">*</b></span>
            <input
              type="date"
              value={fromDate}
              required
              onChange={(event) => {
                setFromDate(event.currentTarget.value)
                setFilterError('')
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
                setFilterError('')
              }}
            />
          </label>
          <label className="coupon-report-filter">
            <span>Select Deity</span>
            <select
              value={deityId}
              disabled={loading}
              onChange={(event) => {
                setDeityId(event.currentTarget.value)
                setNityaSevaId('all')
              }}
            >
              <option value="all">All</option>
              {deities.map((deity) => (
                <option key={deity.id} value={deity.id}>{deity.name}</option>
              ))}
            </select>
          </label>
          <label className="coupon-report-filter">
            <span>Select Seva</span>
            <select
              value={nityaSevaId}
              disabled={loading}
              onChange={(event) => setNityaSevaId(event.currentTarget.value)}
            >
              <option value="all">All</option>
              {availableSevas.map((seva) => (
                <option key={seva.id} value={seva.id}>{seva.sevaName}</option>
              ))}
            </select>
          </label>
        </div>
        {filterError && <p className="coupon-report-error" role="alert">{filterError}</p>}
        <div className="coupon-report-filter-actions">
          <button
            className="settings-primary-button"
            type="submit"
            disabled={loading || !fromDate || !toDate}
          >
            <Search size={15} />
            Search
          </button>
          <button className="secondary-button" type="button" onClick={clearFilters}>
            <RotateCcw size={14} />
            Clear
          </button>
          <button
            className="secondary-button"
            type="button"
            onClick={printReport}
            disabled={loading || filteredBookings.length === 0}
          >
            <FileText size={15} /> Print PDF
          </button>
          <button
            className="settings-primary-button"
            type="button"
            onClick={exportExcel}
            disabled={loading || exporting || filteredBookings.length === 0}
          >
            <Download size={15} /> {exporting ? 'Exporting…' : 'Excel'}
          </button>
        </div>
      </form>

      {exportError && <p className="coupon-report-error" role="alert">{exportError}</p>}

      <section className="coupon-report-data-panel">
        <div className="coupon-report-table-heading">
          <div>
            <h2>Nitya Seva Receipts</h2>
            <p>
              {loading
                ? 'Loading receipts…'
                : `${filteredBookings.length} receipt${filteredBookings.length === 1 ? '' : 's'} in the selected range`}
            </p>
          </div>
          <label className="coupon-report-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search report records"
              aria-label="Search Nitya Seva report records"
              value={searchText}
              onChange={(event) => {
                setSearchText(event.currentTarget.value)
                setPage(1)
              }}
            />
          </label>
        </div>

        {loadError && !loading && bookings === null ? (
          <div className="coupon-report-empty" role="alert">
            <strong>Unable to load report</strong>
            <span>{loadError}</span>
          </div>
        ) : loading ? (
          <div className="coupon-report-empty" role="status">
            <strong>Loading receipts</strong>
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="coupon-report-empty" role="status">
            <strong>No records found</strong>
            <span>No Nitya Seva receipts match the selected dates and search.</span>
          </div>
        ) : (
          <>
            <div className="coupon-report-table-wrap">
              <table className="coupon-report-table nitya-seva-report-table">
                <thead>
                  <tr>
                    <th scope="col">Receipt No.</th>
                    <th scope="col">Full Name</th>
                    <th scope="col">Deity</th>
                    <th scope="col">Seva</th>
                    <th scope="col">Payment Type</th>
                    <th scope="col">Amount (Rs.)</th>
                    <th scope="col">Receipt Date</th>
                    <th scope="col">Status</th>
                    <th scope="col">Cancellation Reason</th>
                    <th scope="col">Cancellation Date</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleBookings.map((booking) => (
                    <tr key={booking.id} className={(booking as NityaSevaBooking & { status?: string }).status === 'CANCELLED' ? 'receipt-row-cancelled' : undefined}>
                      <td className="coupon-report-bill-number">
                        {booking.receiptNumber}
                        {(booking as NityaSevaBooking & { status?: string }).status === 'CANCELLED' && (
                          <span className="receipt-status-cancelled"> CANCELLED</span>
                        )}
                      </td>
                      <td>{`${booking.sevedar.firstName} ${booking.sevedar.lastName}`.trim()}</td>
                      <td>{sevaItemNames(booking, 'deityName')}</td>
                      <td>{sevaItemNames(booking, 'sevaName')}</td>
                      <td>{paymentTypeWithBank(booking.payment)}</td>
                      <td className="coupon-report-amount">
                        {formatRupees(booking.totalAmountRupees)}
                      </td>
                      <td>{formatReceiptDate(booking.createdAt)}</td>
                      <td>{(booking as NityaSevaBooking & { status?: string }).status === 'CANCELLED'
                        ? <span className="receipt-status-cancelled">CANCELLED</span>
                        : 'ACTIVE'}</td>
                      <td>{(booking as NityaSevaBooking & { cancellationReason?: string }).cancellationReason ?? '—'}</td>
                      <td>{(booking as NityaSevaBooking & { cancelledAt?: string }).cancelledAt
                        ? formatReceiptDate((booking as NityaSevaBooking & { cancelledAt?: string }).cancelledAt as string)
                        : '—'}</td>
                      <td>
                        <div className="coupon-report-row-actions">
                          <button
                            className="coupon-report-action coupon-report-view-action"
                            type="button"
                            aria-label={`View Receipt ${booking.receiptNumber}`}
                            title="View Receipt"
                            onClick={() => setViewReceipt(booking)}
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            className="coupon-report-action coupon-report-print-action"
                            type="button"
                            aria-label={`Print Receipt ${booking.receiptNumber}`}
                            title="Print Receipt"
                            onClick={() => printBookingReceipt(booking)}
                          >
                            <Printer size={14} />
                          </button>
                          <button
                            className="coupon-report-action coupon-report-cancel-action"
                            type="button"
                            title="Cancel Receipt"
                            aria-label={`Cancel Receipt ${booking.receiptNumber}`}
                            disabled={(booking as NityaSevaBooking & { status?: string }).status === 'CANCELLED' || cancellingId === booking.id}
                            onClick={() => void cancelBooking(booking)}
                          >
                            <XCircle size={14} />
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
                Showing {firstEntry}–{lastEntry} of {filteredBookings.length}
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
                  {pageSizes.map((size) => (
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

      {summaryError && (
        <p className="coupon-report-error" role="alert">
          Unable to load payment summary: {summaryError}
        </p>
      )}
      <section
        className="coupon-report-summary nitya-seva-report-summary"
        aria-label="Payment summary"
      >
        {summaryItems.map(([label, amount]) => (
          <div
            className={label === 'Total Amount' ? 'coupon-report-summary-total' : undefined}
            key={label}
          >
            <span>{label}</span>
            <strong>{displaySummaryAmount(amount)}</strong>
          </div>
        ))}
      </section>

      <p className="nitya-seva-payment-attribution">
        Payment Received By: <strong>Unassigned</strong> :{' '}
        <strong>{displaySummaryAmount(paymentSummary?.total)}</strong>
      </p>

      <div className="nitya-seva-report-print-container" aria-hidden="true">
        <section className="nitya-seva-report-print-content">
          <h1>Nitya Seva Report</h1>
          <p>From {reportFromDate} to {reportToDate}</p>
          <table className="nitya-seva-report-print-table">
            <thead>
              <tr>
                <th>Receipt No.</th>
                <th>Full Name</th>
                <th>Payment Type</th>
                <th>Total (Rs.)</th>
                <th>Receipt Date</th>
              </tr>
            </thead>
            <tbody>
              {filteredBookings.map((booking) => (
                <tr key={booking.id}>
                  <td>{booking.receiptNumber}</td>
                  <td>{`${booking.sevedar.firstName} ${booking.sevedar.lastName}`.trim()}</td>
                  <td>{paymentTypeWithBank(booking.payment)}</td>
                  <td>{formatRupees(booking.totalAmountRupees)}</td>
                  <td>{formatReceiptDate(booking.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="nitya-seva-report-print-summary">
            {summaryItems.map(([label, amount]) => (
              <p key={label}><strong>{label}:</strong> {displaySummaryAmount(amount)}</p>
            ))}
          </div>
          <p>
            Payment Received By: Unassigned : {displaySummaryAmount(paymentSummary?.total)}
          </p>
        </section>
      </div>

      {printReceipt && (
        <div className="nitya-seva-print-container" aria-hidden="true">
          <NityaSevaReceipt booking={printReceipt} />
        </div>
      )}

      {viewReceipt && (
        <div className="nitya-modal-backdrop nitya-receipt-backdrop">
          <section
            className="nitya-receipt-modal nitya-report-receipt-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Nitya Seva receipt ${viewReceipt.receiptNumber}`}
          >
            <header className="nitya-receipt-modal-heading">
              <div>
                <strong>Nitya Seva Receipt</strong>
                <span>{viewReceipt.receiptNumber}</span>
              </div>
              <button
                className="secondary-button"
                type="button"
                onClick={() => setViewReceipt(null)}
                aria-label="Close receipt"
              >
                <X size={16} />
              </button>
            </header>
            <NityaSevaReceipt booking={viewReceipt} />
          </section>
        </div>
      )}
    </main>
  )
}
