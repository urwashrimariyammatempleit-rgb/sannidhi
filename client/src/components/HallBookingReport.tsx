'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Download, Eye, Printer, RotateCcw, Search, XCircle } from 'lucide-react'
import { getHallBookings } from '@/services/hallBookings'
import type { HallBooking } from '@/types/hallBooking'
import { formatRupees } from '@/utils/currency'
import { downloadReportWorkbook, reportExcelDate } from '@/utils/sevaReportExcel'
import { cancelReceipt } from '@/services/receiptCancellation'
import HallBookingReceipt from '@/components/HallBookingReceipt'
import { flushSync } from 'react-dom'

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

function formatDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00+05:30`)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(date).replace(/\//g, '-')
}

function paymentLabel(mode: string): string {
  const labels: Record<string, string> = {
    CASH: 'Cash',
    CHEQUE: 'Cheque',
    ONLINE: 'Online',
    POS: 'POS',
    ADVANCE_BOOKING: 'Advance Booking',
    PARTIAL_PAYMENT: 'Partial Payment',
  }
  return labels[mode] ?? mode
}

export default function HallBookingReport() {
  const [today] = useState(() => templeDateKey(new Date().toISOString()))
  const [fromDate, setFromDate] = useState(today)
  const [toDate, setToDate] = useState(today)
  const [paymentType, setPaymentType] = useState('all')
  const [searchText, setSearchText] = useState('')
  const [applied, setApplied] = useState({
    fromDate: today,
    toDate: today,
    paymentType: 'all',
    searchText: '',
  })
  const [bookings, setBookings] = useState<HallBooking[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [viewBooking, setViewBooking] = useState<HallBooking | null>(null)
  const [printBooking, setPrintBooking] = useState<HallBooking | null>(null)

  useEffect(() => {
    let active = true
    getHallBookings()
      .then((loaded) => {
        if (active) setBookings(loaded)
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Unable to load Hall Booking records.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const rows = useMemo(() => {
    const search = applied.searchText.trim().toLocaleLowerCase()
    return bookings.filter((booking) => {
      const date = templeDateKey(booking.createdAt)
      if (date < applied.fromDate || date > applied.toDate) return false
      if (applied.paymentType !== 'all' && booking.paymentMode !== applied.paymentType) return false
      if (search) {
        const haystack = [
          booking.receiptNumber,
          `${booking.firstName} ${booking.lastName}`,
          booking.mobileNumber,
        ].join(' ').toLocaleLowerCase()
        if (!haystack.includes(search)) return false
      }
      return true
    })
  }, [applied, bookings])

  const summary = useMemo(() => ({
    bookingCount: rows.filter((row) => row.status !== 'CANCELLED').length,
    rent: rows.filter((row) => row.status !== 'CANCELLED').reduce((total, row) => total + row.rentAmountRupees, 0),
    cgst: rows.filter((row) => row.status !== 'CANCELLED').reduce((total, row) => total + row.cgstAmountRupees, 0),
    sgst: rows.filter((row) => row.status !== 'CANCELLED').reduce((total, row) => total + row.sgstAmountRupees, 0),
    grandTotal: rows.filter((row) => row.status !== 'CANCELLED').reduce((total, row) => total + row.totalAmountRupees, 0),
    received: rows.filter((row) => row.status !== 'CANCELLED').reduce((total, row) => total + row.amountPaidRupees, 0),
    balance: rows.filter((row) => row.status !== 'CANCELLED').reduce((total, row) => total + row.balanceAmountRupees, 0),
  }), [rows])
  const cancelledBookingCount = rows.filter((row) => row.status === 'CANCELLED').length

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
    setApplied({ fromDate, toDate, paymentType, searchText })
  }

  function clearFilters() {
    setFromDate(today)
    setToDate(today)
    setPaymentType('all')
    setSearchText('')
    setError('')
    setApplied({ fromDate: today, toDate: today, paymentType: 'all', searchText: '' })
  }

  async function cancelBooking(booking: HallBooking) {
    if (booking.status === 'CANCELLED') return
    if (!window.confirm('Are you sure you want to cancel this receipt? This action will mark the receipt as cancelled.')) return
    const reason = window.prompt('Cancellation reason (optional):', '') ?? ''
    setCancellingId(booking.id)
    try {
      await cancelReceipt('hall', booking.id, reason)
      setBookings((current) => current.map((record) =>
        record.id === booking.id
          ? { ...record, status: 'CANCELLED', cancellationReason: reason, cancelledAt: new Date().toISOString() }
          : record,
      ))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to cancel Hall Booking receipt.')
    } finally {
      setCancellingId(null)
    }
  }

  function reprintBooking(booking: HallBooking) {
    flushSync(() => setPrintBooking(booking))
    document.body.classList.add('temple-receipt-printing')
    window.setTimeout(() => {
      try {
        window.print()
      } finally {
        document.body.classList.remove('temple-receipt-printing')
      }
    }, 100)
  }

  function printReport() {
    document.body.classList.add('hall-booking-report-printing')
    try {
      window.print()
    } finally {
      document.body.classList.remove('hall-booking-report-printing')
    }
  }

  async function exportExcel() {
    const headings = [
      'Sl. No.',
      'Receipt Number',
      'Booking Date',
      'Event Name',
      'Customer Name',
      'Mobile Number',
      'Hall Name',
      'Floor',
      'Charge Name',
      'Rent Amount',
      'CGST',
      'SGST',
      'Grand Total',
      'Payment Type',
      'Amount Paid',
      'Balance Amount',
      'Booking Status',
      'Cancellation Reason',
      'Cancellation Date',
    ]
    try {
      let serial = 0
      const dataRows: Array<Array<string | number | Date>> = []
      rows.forEach((booking) => {
        if (booking.lines.length === 0) {
          serial += 1
          dataRows.push([
            serial, booking.receiptNumber, reportExcelDate(booking.createdAt),
            booking.eventName, `${booking.firstName} ${booking.lastName}`, booking.mobileNumber,
            '—', '—', '—',
            booking.status === 'CANCELLED' ? 0 : booking.rentAmountRupees,
            booking.status === 'CANCELLED' ? 0 : booking.cgstAmountRupees,
            booking.status === 'CANCELLED' ? 0 : booking.sgstAmountRupees,
            booking.status === 'CANCELLED' ? 0 : booking.totalAmountRupees,
            paymentLabel(booking.paymentMode),
            booking.status === 'CANCELLED' ? 0 : booking.amountPaidRupees,
            booking.status === 'CANCELLED' ? 0 : booking.balanceAmountRupees,
            booking.status === 'CANCELLED' ? 'CANCELLED' : booking.paymentStatus,
            booking.cancellationReason ?? '',
            booking.cancelledAt ? reportExcelDate(booking.cancelledAt) : '',
          ])
        } else {
          booking.lines.forEach((line, lineIndex) => {
            serial += 1
            dataRows.push([
              serial, booking.receiptNumber, reportExcelDate(booking.createdAt),
              booking.eventName, `${booking.firstName} ${booking.lastName}`, booking.mobileNumber,
              line.hallName, line.floorName, line.chargeName,
              booking.status === 'CANCELLED' ? 0 : line.baseAmountRupees,
              booking.status === 'CANCELLED' ? 0 : line.cgstAmountRupees,
              booking.status === 'CANCELLED' ? 0 : line.sgstAmountRupees,
              booking.status === 'CANCELLED' ? 0 : line.lineTotalRupees,
              paymentLabel(booking.paymentMode),
              booking.status === 'CANCELLED' ? 0 : lineIndex === 0 ? booking.amountPaidRupees : 0,
              booking.status === 'CANCELLED' ? 0 : lineIndex === 0 ? booking.balanceAmountRupees : 0,
              booking.status === 'CANCELLED' ? 'CANCELLED' : booking.paymentStatus,
              booking.cancellationReason ?? '',
              booking.cancelledAt ? reportExcelDate(booking.cancelledAt) : '',
            ])
          })
        }
      })
      await downloadReportWorkbook({
        sheetName: 'Hall Booking',
        headings,
        widths: [10, 23, 18, 24, 28, 18, 24, 18, 24, 18, 16, 16, 18, 22, 18, 18, 18, 32, 18],
        rows: dataRows,
        currencyColumns: [9, 10, 11, 12, 14, 15],
        totalColumn: 12,
        total: summary.grandTotal,
        totals: {
          9: summary.rent,
          10: summary.cgst,
          11: summary.sgst,
          14: summary.received,
          15: summary.balance,
        },
      }, `hall-booking-report-${applied.fromDate}-to-${applied.toDate}.xlsx`)
    } catch (exportError) {
      setError(exportError instanceof Error
        ? `Unable to export Hall Booking report: ${exportError.message}`
        : 'Unable to export Hall Booking report.')
    }
  }

  return (
    <>
    <main className="page coupon-report-page nitya-seva-report-page hall-booking-report">
      <div className="coupon-report-heading">
        <div>
          <span className="settings-eyebrow">REPORTS</span>
          <h1>Hall Booking Report</h1>
          <p>Review hall bookings, collections and balances.</p>
        </div>
      </div>

      <form className="coupon-report-filter-panel" onSubmit={applyFilters}>
        <div className="coupon-report-filter-grid nitya-seva-report-filter-grid">
          <label className="coupon-report-filter">
            <span>From Date <b aria-hidden="true">*</b></span>
            <input type="date" value={fromDate} required onChange={(event) => setFromDate(event.target.value)} />
          </label>
          <label className="coupon-report-filter">
            <span>To Date <b aria-hidden="true">*</b></span>
            <input type="date" value={toDate} min={fromDate} required onChange={(event) => setToDate(event.target.value)} />
          </label>
          <label className="coupon-report-filter">
            <span>Payment Type</span>
            <select value={paymentType} onChange={(event) => setPaymentType(event.target.value)}>
              <option value="all">All</option>
              <option value="CASH">Cash</option>
              <option value="CHEQUE">Cheque</option>
              <option value="ONLINE">Online</option>
              <option value="POS">POS</option>
              <option value="ADVANCE_BOOKING">Advance Booking</option>
              <option value="PARTIAL_PAYMENT">Partial Payment</option>
            </select>
          </label>
          <label className="coupon-report-filter">
            <span>Search</span>
            <input type="search" value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Receipt, customer or mobile" />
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
            className="secondary-button"
            type="button"
            onClick={printReport}
            disabled={loading}
          >
            <Printer size={15} /> Print / Save PDF
          </button>
          <button className="settings-primary-button" type="button" onClick={exportExcel} disabled={loading || rows.length === 0}>
            <Download size={15} /> Excel
          </button>
        </div>
      </form>

      <section className="coupon-report-summary" aria-label="Hall Booking summary">
        <div><span>Total Bookings</span><strong>{summary.bookingCount}</strong></div>
        <div><span>Total Rent</span><strong>{formatRupees(summary.rent)}</strong></div>
        <div><span>CGST</span><strong>{formatRupees(summary.cgst)}</strong></div>
        <div><span>SGST</span><strong>{formatRupees(summary.sgst)}</strong></div>
        <div><span>Booking Amount</span><strong>{formatRupees(summary.grandTotal)}</strong></div>
        <div><span>Amount Received</span><strong>{formatRupees(summary.received)}</strong></div>
        <div className="coupon-report-summary-total"><span>Outstanding Balance</span><strong>{formatRupees(summary.balance)}</strong></div>
      </section>

      <section className="coupon-report-data-panel">
        <div className="coupon-report-table-wrap">
          <table className="coupon-report-table nitya-seva-report-table">
            <thead>
              <tr>
                <th>Sl. No.</th><th>Receipt Number</th><th>Booking Date</th><th>Event Name</th>
                <th>Customer Name</th><th>Mobile Number</th><th>Hall Name</th><th>Floor</th>
                <th>Charge Name</th><th>Rent Amount</th><th>CGST</th><th>SGST</th>
                <th>Grand Total</th><th>Payment Type</th><th>Amount Paid</th>
                <th>Balance Amount</th><th>Booking Status</th><th>Cancellation Reason</th><th>Cancellation Date</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={20} className="coupon-report-empty">Loading Hall Booking records...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={20} className="coupon-report-empty">No Hall Booking records found.</td></tr>
              ) : rows.flatMap((booking) => {
                const lines = booking.lines.length > 0 ? booking.lines : [{
                  hallName: '—', floorName: '—', chargeName: '—',
                  baseAmountRupees: booking.rentAmountRupees,
                  cgstAmountRupees: booking.cgstAmountRupees,
                  sgstAmountRupees: booking.sgstAmountRupees,
                  lineTotalRupees: booking.totalAmountRupees,
                }]
                return lines.map((line, index) => (
                  <tr
                    key={`${booking.id}-${index}`}
                    className={booking.status === 'CANCELLED' ? 'receipt-row-cancelled' : undefined}
                  >
                    <td>{index === 0 ? rows.indexOf(booking) + 1 : ''}</td>
                    <td className="coupon-report-bill-number">{booking.receiptNumber}</td>
                    <td>{formatDate(booking.createdAt)}</td>
                    <td>{booking.eventName}</td>
                    <td>{booking.firstName} {booking.lastName}</td>
                    <td>{booking.mobileNumber}</td>
                    <td>{line.hallName}</td>
                    <td>{line.floorName}</td>
                    <td>{line.chargeName}</td>
                    <td className="coupon-report-amount">{formatRupees(line.baseAmountRupees)}</td>
                    <td className="coupon-report-amount">{formatRupees(line.cgstAmountRupees)}</td>
                    <td className="coupon-report-amount">{formatRupees(line.sgstAmountRupees)}</td>
                    <td className="coupon-report-amount">{formatRupees(line.lineTotalRupees)}</td>
                    <td>{paymentLabel(booking.paymentMode)}</td>
                    <td className="coupon-report-amount">{index === 0 ? formatRupees(booking.amountPaidRupees) : '—'}</td>
                    <td className="coupon-report-amount">{index === 0 ? formatRupees(booking.balanceAmountRupees) : '—'}</td>
                    <td>
                      {booking.status === 'CANCELLED'
                        ? <span className="receipt-status-cancelled">CANCELLED</span>
                        : <span>{booking.paymentStatus}</span>}
                    </td>
                    <td>{booking.cancellationReason ?? '—'}</td>
                    <td>{booking.cancelledAt ? formatDate(booking.cancelledAt) : '—'}</td>
                    {index === 0 ? (
                      <td>
                        <div className="coupon-report-row-actions">
                          <button className="coupon-report-action" type="button" title="View" onClick={() => setViewBooking(booking)}><Eye size={14} /></button>
                          <button className="coupon-report-action" type="button" title="Reprint" onClick={() => reprintBooking(booking)}><Printer size={14} /></button>
                          <button
                            className="coupon-report-action coupon-report-cancel-action"
                            type="button"
                            title="Cancel"
                            disabled={booking.status === 'CANCELLED' || cancellingId === booking.id}
                            onClick={() => void cancelBooking(booking)}
                          ><XCircle size={14} /></button>
                        </div>
                      </td>
                    ) : <td />}
                  </tr>
                ))
              })}
            </tbody>
          </table>
        </div>
      </section>
      <div className="hall-booking-report-print-container" aria-hidden="true">
        <article className="hall-booking-report-print-document">
          <header className="hall-booking-report-print-heading">
            <p className="hall-booking-report-print-temple">ಶ್ರೀ ಮಾರಿಯಮ್ಮ ದೇವಸ್ಥಾನ · Sri Mariyamma Temple</p>
            <h1>Hall Booking Report</h1>
            <p>
              Booking Date: {formatDate(applied.fromDate)} - {formatDate(applied.toDate)}
              {' · '}Payment Type: {applied.paymentType === 'all' ? 'All' : paymentLabel(applied.paymentType)}
            </p>
            {applied.searchText.trim() && <p>Search: {applied.searchText.trim()}</p>}
            <p>Cancelled bookings remain listed; totals exclude cancelled bookings.</p>
          </header>

          <section className="hall-booking-report-print-summary" aria-label="Hall booking totals">
            <div><span>Active Bookings</span><strong>{summary.bookingCount}</strong></div>
            <div><span>Cancelled Bookings</span><strong>{cancelledBookingCount}</strong></div>
            <div><span>Total Rent</span><strong>{formatRupees(summary.rent)}</strong></div>
            <div><span>CGST</span><strong>{formatRupees(summary.cgst)}</strong></div>
            <div><span>SGST</span><strong>{formatRupees(summary.sgst)}</strong></div>
            <div><span>Booking Amount</span><strong>{formatRupees(summary.grandTotal)}</strong></div>
            <div><span>Amount Received</span><strong>{formatRupees(summary.received)}</strong></div>
            <div><span>Outstanding Balance</span><strong>{formatRupees(summary.balance)}</strong></div>
          </section>

          <table className="hall-booking-report-print-table">
            <thead>
              <tr>
                <th>Receipt No. / Booking Date</th>
                <th>Event</th>
                <th>Customer / Mobile</th>
                <th>Hall / Floor / Charge</th>
                <th>Rent (Rs.)</th>
                <th>CGST / SGST (Rs.)</th>
                <th>Grand Total (Rs.)</th>
                <th>Payment Method / Status</th>
                <th>Paid / Balance (Rs.)</th>
                <th>Booking Status / Cancellation</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={10} className="hall-booking-report-print-empty">No hall bookings found for these filters.</td></tr>
              ) : rows.map((booking) => {
                const hallDetails = booking.lines.length > 0
                  ? booking.lines.map((line) =>
                    `${line.hallName} / ${line.floorName} / ${line.chargeName}`,
                  ).join('; ')
                  : '—'
                const cancellationDetails = booking.status === 'CANCELLED'
                  ? [
                    'CANCELLED',
                    booking.cancelledAt ? formatDate(booking.cancelledAt) : '',
                    booking.cancellationReason ?? '',
                  ].filter(Boolean).join(' · ')
                  : booking.paymentStatus
                return (
                  <tr key={booking.id} className={booking.status === 'CANCELLED' ? 'receipt-row-cancelled' : undefined}>
                    <td>{booking.receiptNumber}<small>{formatDate(booking.createdAt)}</small></td>
                    <td>{booking.eventName}</td>
                    <td>{booking.firstName} {booking.lastName}<small>{booking.mobileNumber}</small></td>
                    <td>{hallDetails}</td>
                    <td>{formatRupees(booking.rentAmountRupees)}</td>
                    <td>
                      CGST {formatRupees(booking.cgstAmountRupees)}
                      <small>SGST {formatRupees(booking.sgstAmountRupees)}</small>
                    </td>
                    <td>{formatRupees(booking.totalAmountRupees)}</td>
                    <td>{paymentLabel(booking.paymentMode)}<small>{booking.paymentStatus}</small></td>
                    <td>
                      Paid {formatRupees(booking.amountPaidRupees)}
                      <small>Balance {formatRupees(booking.balanceAmountRupees)}</small>
                    </td>
                    <td>{cancellationDetails}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4}>GRAND TOTAL (ACTIVE BOOKINGS)</td>
                <td>{formatRupees(summary.rent)}</td>
                <td>CGST {formatRupees(summary.cgst)}<small>SGST {formatRupees(summary.sgst)}</small></td>
                <td>{formatRupees(summary.grandTotal)}</td>
                <td />
                <td>Paid {formatRupees(summary.received)}<small>Balance {formatRupees(summary.balance)}</small></td>
                <td />
              </tr>
            </tfoot>
          </table>
        </article>
      </div>
      {viewBooking && (
        <div className="nitya-modal-backdrop nitya-receipt-backdrop" role="presentation">
          <section className="nitya-receipt-modal" role="dialog" aria-modal="true" aria-label="Hall Booking receipt">
            <HallBookingReceipt booking={viewBooking} />
            <button className="secondary-button" type="button" onClick={() => setViewBooking(null)}>Close</button>
          </section>
        </div>
      )}
    </main>
    <div className="nitya-seva-print-container" aria-hidden="true">
      {printBooking && <HallBookingReceipt booking={printBooking} />}
    </div>
    </>
  )
}
