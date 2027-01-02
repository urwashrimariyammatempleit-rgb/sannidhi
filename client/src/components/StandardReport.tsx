'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { CalendarDays, Download, Eye, Printer, RotateCcw, Search, XCircle } from 'lucide-react'
import DonationReceipt from '@/components/DonationReceipt'
import MiscellaneousReceiptPaper from '@/components/MiscellaneousReceiptPaper'
import NityaSevaReceipt from '@/components/NityaSevaReceipt'
import { getDeities } from '@/services/deities'
import { getShashwathaSevas } from '@/services/shashwathaSevas'
import { getShashwathaSevaBookingsForReport } from '@/services/shashwathaSevaBooking'
import { getDonationBookings } from '@/services/donationBookings'
import { getDonationTypes } from '@/services/donationTypes'
import { getMiscellaneousReceipts } from '@/services/miscellaneousReceipts'
import { miscellaneousReceiptItemsApi } from '@/services/namedMasters'
import type { Deity } from '@/types/deity'
import type { DonationBooking } from '@/types/donationBooking'
import type { DonationType } from '@/types/donationType'
import type { MiscellaneousReceipt } from '@/types/miscellaneousReceipt'
import type { ShashwathaSeva } from '@/types/shashwathaSeva'
import type { ShashwathaSevaBooking } from '@/types/shashwathaSevaBooking'
import type { NamedMasterEntry } from '@/types/namedMaster'
import { formatRupees } from '@/utils/currency'
import {
  downloadReportWorkbook,
  reportExcelDate,
  sevaReportHeadings,
  sevaReportWidths,
} from '@/utils/sevaReportExcel'
import { cancelReceipt } from '@/services/receiptCancellation'

export type StandardReportKind = 'shashwatha' | 'donation' | 'miscellaneous'

type ReportRow = {
  id: string
  receiptNumber: string
  date: string
  fullName: string
  deityId: string
  deityName: string
  deityIds: string[]
  sevaId: string
  sevaName: string
  sevaIds: string[]
  mode: string
  amount: number
  status?: 'ACTIVE' | 'CANCELLED'
  cancellationReason?: string
  cancelledAt?: string
}

type PrintableReceipt =
  | { kind: 'shashwatha'; record: ShashwathaSevaBooking }
  | { kind: 'donation'; record: DonationBooking }
  | { kind: 'miscellaneous'; record: MiscellaneousReceipt }

type ReportFilters = {
  fromDate: string
  toDate: string
  deityId: string
  sevaId: string
}

type PujaDateReportRow = {
  id: string
  bookingId: string
  receiptNumber: string
  fullName: string
  deityName: string
  sevaName: string
  pujaDate: string
  quantity: number
  mode: string
  amount: number
  receiptDate: string
  status: 'ACTIVE' | 'CANCELLED'
}

type PujaDateReportTotals = {
  scheduledQuantity: number
  totalAmount: number
}

const reportLabels: Record<StandardReportKind, { title: string; description: string }> = {
  shashwatha: {
    title: 'Shashwatha Seva Receipts',
    description: 'Review Shashwatha Seva receipts and payment collections.',
  },
  donation: {
    title: 'Donation Report',
    description: 'Review donation receipts and payment collections.',
  },
  miscellaneous: {
    title: 'Miscellaneous Report',
    description: 'Review miscellaneous receipts and payment collections.',
  },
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

function formatReceiptDate(value: string): string {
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

function formatPujaDate(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(date)
}

function paymentModeLabel(mode: string): string {
  switch (mode.toUpperCase()) {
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
      return mode
  }
}

function isValidPujaDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function shashwathaRows(bookings: ShashwathaSevaBooking[]): ReportRow[] {
  return bookings.map((booking) => {
    const firstItem = booking.items[0]
    return {
      id: booking.id,
      receiptNumber: booking.receiptNumber,
      date: booking.createdAt,
      fullName: `${booking.sevedar.firstName} ${booking.sevedar.lastName}`.trim(),
      deityId: firstItem?.deityId ?? '',
      deityName: [...new Set(booking.items.map((item) => item.deityName).filter(Boolean))].join(', '),
      deityIds: [...new Set(booking.items.map((item) => item.deityId).filter(Boolean))],
      sevaId: firstItem?.shashwathaSevaId ?? '',
      sevaName: [...new Set(booking.items.map((item) => item.sevaName).filter(Boolean))].join(', '),
      sevaIds: [...new Set(booking.items.map((item) => item.shashwathaSevaId).filter(Boolean))],
      mode: booking.payment.mode,
      amount: booking.payment.amountReceivedRupees,
      status: (booking as ShashwathaSevaBooking & { status?: 'ACTIVE' | 'CANCELLED' }).status ?? 'ACTIVE',
      cancellationReason: (booking as ShashwathaSevaBooking & { cancellationReason?: string }).cancellationReason,
      cancelledAt: (booking as ShashwathaSevaBooking & { cancelledAt?: string }).cancelledAt,
    }
  })
}

function filterReportRows(rows: ReportRow[], filters: ReportFilters): ReportRow[] {
  return rows.filter((row) => {
    const date = templeDateKey(row.date)
    if (!date || date < filters.fromDate || date > filters.toDate) return false
    if (filters.deityId !== 'all' && !row.deityIds.includes(filters.deityId)) return false
    if (filters.sevaId !== 'all' && !row.sevaIds.includes(filters.sevaId)) return false
    return true
  })
}

function shashwathaPujaDateRows(bookings: ShashwathaSevaBooking[]): PujaDateReportRow[] {
  return bookings.flatMap((booking) => booking.items.flatMap((item, index) => {
    if (!isValidPujaDate(item.performanceDate)) return []
    return [{
      id: `${booking.id}:${item.id || index}`,
      bookingId: booking.id,
      receiptNumber: booking.receiptNumber,
      fullName: `${booking.sevedar.firstName} ${booking.sevedar.lastName}`.trim(),
      deityName: item.deityName,
      sevaName: item.sevaName,
      pujaDate: item.performanceDate,
      quantity: item.quantity,
      mode: booking.payment.mode,
      amount: item.totalAmountRupees,
      receiptDate: booking.createdAt,
      status: (booking as ShashwathaSevaBooking & { status?: 'ACTIVE' | 'CANCELLED' }).status ?? 'ACTIVE',
    }]
  }))
}

function filterPujaDateRows(
  rows: PujaDateReportRow[],
  fromDate: string,
  toDate: string,
): PujaDateReportRow[] {
  const fromMonthDay = fromDate.slice(5)
  const toMonthDay = toDate.slice(5)
  const rangeWrapsYear = fromMonthDay > toMonthDay

  return rows
    .filter((row) => {
      const monthDay = row.pujaDate.slice(5)
      return rangeWrapsYear
        ? monthDay >= fromMonthDay || monthDay <= toMonthDay
        : monthDay >= fromMonthDay && monthDay <= toMonthDay
    })
    .sort((left, right) =>
      left.pujaDate.slice(5).localeCompare(right.pujaDate.slice(5)) ||
      left.receiptNumber.localeCompare(right.receiptNumber),
    )
}

function pujaDateReportTotals(rows: PujaDateReportRow[]): PujaDateReportTotals {
  return rows.reduce((totals, row) => {
    if (row.status !== 'CANCELLED') {
      totals.scheduledQuantity += row.quantity
      totals.totalAmount += row.amount
    }
    return totals
  }, { scheduledQuantity: 0, totalAmount: 0 })
}

function pujaDateExcelRows(
  rows: PujaDateReportRow[],
  formatDate: (value: string) => string,
  toExcelDate: (value: string) => Date,
): Array<Array<string | number | Date>> {
  return rows.map((row) => [
    row.receiptNumber,
    row.fullName,
    row.deityName,
    row.sevaName,
    formatDate(row.pujaDate),
    paymentModeLabel(row.mode),
    row.amount,
    toExcelDate(row.receiptDate),
    row.status,
  ])
}

function donationRows(bookings: DonationBooking[]): ReportRow[] {
  return bookings.map((booking) => {
    const firstItem = booking.items[0]
    return {
      id: booking.id,
      receiptNumber: booking.receiptNumber,
      date: booking.createdAt,
      fullName: `${booking.sevedar.firstName} ${booking.sevedar.lastName}`.trim(),
      deityId: '',
      deityName: '',
      deityIds: [],
      sevaId: firstItem?.donationTypeId ?? '',
      sevaName: [...new Set(booking.items.map((item) => item.donationType).filter(Boolean))].join(', '),
      sevaIds: [...new Set(booking.items.map((item) => item.donationTypeId).filter(Boolean))],
      mode: booking.payment.mode,
      amount: booking.payment.amountReceivedRupees,
      status: (booking as DonationBooking & { status?: 'ACTIVE' | 'CANCELLED' }).status ?? 'ACTIVE',
      cancellationReason: (booking as DonationBooking & { cancellationReason?: string }).cancellationReason,
      cancelledAt: (booking as DonationBooking & { cancelledAt?: string }).cancelledAt,
    }
  })
}

function miscellaneousRows(receipts: MiscellaneousReceipt[]): ReportRow[] {
  return receipts.map((receipt) => {
    const firstItem = receipt.items[0]
    return {
      id: receipt.id,
      receiptNumber: receipt.receiptNumber,
      date: receipt.createdAt,
      fullName: `${receipt.sevedar.firstName} ${receipt.sevedar.lastName}`.trim(),
      deityId: '',
      deityName: '',
      deityIds: [],
      sevaId: firstItem?.itemId ?? '',
      sevaName: [...new Set(receipt.items.map((item) => item.itemName).filter(Boolean))].join(', '),
      sevaIds: [...new Set(receipt.items.map((item) => item.itemId).filter(Boolean))],
      mode: receipt.payment.mode,
      amount: receipt.payment.amountReceivedRupees,
      status: (receipt as MiscellaneousReceipt & { status?: 'ACTIVE' | 'CANCELLED' }).status ?? 'ACTIVE',
      cancellationReason: (receipt as MiscellaneousReceipt & { cancellationReason?: string }).cancellationReason,
      cancelledAt: (receipt as MiscellaneousReceipt & { cancelledAt?: string }).cancelledAt,
    }
  })
}

export default function StandardReport({ kind }: { kind: StandardReportKind }) {
  const [today] = useState(() => templeDateKey(new Date().toISOString()))
  const [pujaFromDate, setPujaFromDate] = useState(today)
  const [pujaToDate, setPujaToDate] = useState(today)
  const [appliedPujaDates, setAppliedPujaDates] = useState({ fromDate: today, toDate: today })
  const [pujaDateFilterError, setPujaDateFilterError] = useState('')
  const [fromDate, setFromDate] = useState(today)
  const [toDate, setToDate] = useState(today)
  const [deityId, setDeityId] = useState('all')
  const [sevaId, setSevaId] = useState('all')
  const [appliedFilters, setAppliedFilters] = useState<ReportFilters>({
    fromDate: today,
    toDate: today,
    deityId: 'all',
    sevaId: 'all',
  })
  const [rows, setRows] = useState<ReportRow[]>([])
  const [pujaDateRows, setPujaDateRows] = useState<PujaDateReportRow[]>([])
  const [deities, setDeities] = useState<Deity[]>([])
  const [shashwathaSevas, setShashwathaSevas] = useState<ShashwathaSeva[]>([])
  const [donationTypes, setDonationTypes] = useState<DonationType[]>([])
  const [miscellaneousItems, setMiscellaneousItems] = useState<NamedMasterEntry[]>([])
  const [receiptRecords, setReceiptRecords] = useState<PrintableReceipt[]>([])
  const [printReceipt, setPrintReceipt] = useState<PrintableReceipt | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filterError, setFilterError] = useState('')
  const [cancellingId, setCancellingId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([
      getDeities(),
      kind === 'shashwatha'
        ? getShashwathaSevas()
        : kind === 'donation'
          ? getDonationTypes()
          : miscellaneousReceiptItemsApi.list(),
      kind === 'shashwatha'
        ? getShashwathaSevaBookingsForReport()
        : kind === 'donation'
          ? getDonationBookings()
          : getMiscellaneousReceipts(),
    ])
      .then(([loadedDeities, loadedMasters, loadedRecords]) => {
        if (!active) return
        setDeities(loadedDeities)
        if (kind === 'shashwatha') {
          setShashwathaSevas(loadedMasters as ShashwathaSeva[])
          const bookings = loadedRecords as ShashwathaSevaBooking[]
          setReceiptRecords(bookings.map((record) => ({ kind: 'shashwatha', record })))
          setRows(shashwathaRows(bookings))
          setPujaDateRows(shashwathaPujaDateRows(bookings))
        } else if (kind === 'donation') {
          setDonationTypes(loadedMasters as DonationType[])
          const bookings = loadedRecords as DonationBooking[]
          setReceiptRecords(bookings.map((record) => ({ kind: 'donation', record })))
          setRows(donationRows(bookings))
        } else {
          setMiscellaneousItems(loadedMasters as NamedMasterEntry[])
          const receipts = loadedRecords as MiscellaneousReceipt[]
          setReceiptRecords(receipts.map((record) => ({ kind: 'miscellaneous', record })))
          setRows(miscellaneousRows(receipts))
        }
        setLoading(false)
      })
      .catch((requestError: unknown) => {
        if (!active) return
        setError(requestError instanceof Error ? requestError.message : 'Unable to load report data.')
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [kind])

  const availableSevas = useMemo(() => {
    if (kind === 'shashwatha') {
      return shashwathaSevas
        .filter((seva) => deityId === 'all' || seva.deityId === deityId)
        .map((seva) => ({ id: seva.id, name: seva.sevaName }))
    }
    if (kind === 'donation') {
      return donationTypes.map((type) => ({ id: type.id, name: type.donationType }))
    }
    return miscellaneousItems.map((item) => ({ id: item.id, name: item.name }))
  }, [deityId, donationTypes, kind, miscellaneousItems, shashwathaSevas])

  const filteredRows = useMemo(
    () => filterReportRows(rows, appliedFilters),
    [appliedFilters, rows],
  )

  const filteredPujaDateRows = useMemo(() =>
    filterPujaDateRows(pujaDateRows, appliedPujaDates.fromDate, appliedPujaDates.toDate),
  [appliedPujaDates, pujaDateRows])

  const pujaDateTotals = useMemo(
    () => pujaDateReportTotals(filteredPujaDateRows),
    [filteredPujaDateRows],
  )
  const activePujaDateRows = filteredPujaDateRows.filter((row) => row.status !== 'CANCELLED')

  function printReport() {
    document.body.classList.add('standard-report-printing')
    try {
      window.print()
    } finally {
      document.body.classList.remove('standard-report-printing')
    }
  }

  const totals = useMemo(() => {
    const result = { cash: 0, cheque: 0, online: 0, pos: 0, upi: 0, total: 0 }
    filteredRows.forEach((row) => {
      if (row.status === 'CANCELLED') return
      const mode = row.mode.toUpperCase()
      if (mode === 'CASH') result.cash += row.amount
      else if (mode === 'CHEQUE') result.cheque += row.amount
      else if (mode === 'ONLINE') result.online += row.amount
      else if (mode === 'POS') result.pos += row.amount
      else if (mode === 'UPI') result.upi += row.amount
      result.total += row.amount
    })
    return result
  }, [filteredRows])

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
    setAppliedFilters({ fromDate, toDate, deityId, sevaId })
  }

  function applyPujaDateFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!pujaFromDate || !pujaToDate) {
      setPujaDateFilterError('Select both dates to generate the Puja Date report.')
      return
    }
    if (pujaToDate < pujaFromDate) {
      setPujaDateFilterError('To Date cannot be earlier than From Date.')
      return
    }
    setPujaDateFilterError('')
    setAppliedPujaDates({ fromDate: pujaFromDate, toDate: pujaToDate })
  }

  async function cancelRecord(row: ReportRow) {
    if (row.status === 'CANCELLED') return
    if (!window.confirm('Are you sure you want to cancel this receipt? This action will mark the receipt as cancelled.')) return
    const reason = window.prompt('Cancellation reason (optional):', '') ?? ''
    setCancellingId(row.id)
    try {
      const receiptModule = kind === 'shashwatha' ? 'shashwatha' : kind
      await cancelReceipt(receiptModule as 'shashwatha' | 'donation' | 'miscellaneous', row.id, reason)
      setRows((current) => current.map((record) =>
        record.id === row.id
          ? { ...record, status: 'CANCELLED', cancellationReason: reason, cancelledAt: new Date().toISOString() }
          : record,
      ))
      setPujaDateRows((current) => current.map((record) =>
        record.bookingId === row.id ? { ...record, status: 'CANCELLED' } : record,
      ))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to cancel receipt.')
    } finally {
      setCancellingId(null)
    }
  }

  function reprintReceipt(row: ReportRow) {
    const receipt = receiptRecords.find((entry) => entry.record.id === row.id)
    if (!receipt) {
      setError('Receipt details are unavailable. Reload the report and try again.')
      return
    }

    flushSync(() => setPrintReceipt(receipt))
    document.body.classList.add('temple-receipt-printing')
    window.setTimeout(() => {
      try {
        window.print()
      } catch (printError) {
        setError(
          printError instanceof Error
            ? `Unable to print receipt: ${printError.message}`
            : 'Unable to print receipt.',
        )
      } finally {
        document.body.classList.remove('temple-receipt-printing')
        flushSync(() => setPrintReceipt(null))
      }
    }, 100)
  }

  function clearFilters() {
    setFromDate(today)
    setToDate(today)
    setDeityId('all')
    setSevaId('all')
    setFilterError('')
    setAppliedFilters({
      fromDate: today,
      toDate: today,
      deityId: 'all',
      sevaId: 'all',
    })
  }

  function clearPujaDateFilters() {
    setPujaFromDate(today)
    setPujaToDate(today)
    setPujaDateFilterError('')
    setAppliedPujaDates({ fromDate: today, toDate: today })
  }

  async function exportPujaDateExcel() {
    try {
      await downloadReportWorkbook({
        sheetName: 'Shashwatha Puja Date',
        headings: [
          'Receipt Number', 'Full Name', 'Deity', 'Seva Name', 'Puja Date',
          'Payment Type', 'Amount (Rs.)', 'Receipt Date', 'Status',
        ],
        widths: [23, 24, 23, 34, 16, 20, 18, 18, 16],
        rows: pujaDateExcelRows(filteredPujaDateRows, formatPujaDate, reportExcelDate),
        currencyColumns: [6],
        totalColumn: 6,
        total: pujaDateTotals.totalAmount,
      }, `shashwatha-puja-date-report-${appliedPujaDates.fromDate}-to-${appliedPujaDates.toDate}.xlsx`)
    } catch (exportError) {
      setError(exportError instanceof Error
        ? `Unable to export Puja Date report: ${exportError.message}`
        : 'Unable to export Puja Date report.')
    }
  }

  async function exportExcel() {
    if (kind === 'shashwatha') {
      try {
        await downloadReportWorkbook({
          sheetName: 'Shashwatha Seva',
          headings: sevaReportHeadings,
          widths: sevaReportWidths,
          rows: filteredRows.map((row) => [
            row.receiptNumber,
            row.fullName,
            row.deityName,
            row.sevaName,
            paymentModeLabel(row.mode),
            row.amount,
            reportExcelDate(row.date),
            row.status ?? 'ACTIVE',
            row.cancellationReason ?? '',
            row.cancelledAt ? reportExcelDate(row.cancelledAt) : '',
          ]),
          currencyColumns: [5],
          totalColumn: 5,
          total: totals.total,
        }, `shashwatha-report-${appliedFilters.fromDate}-to-${appliedFilters.toDate}.xlsx`)
      } catch (exportError) {
        setError(exportError instanceof Error ? `Unable to export report: ${exportError.message}` : 'Unable to export report.')
      }
      return
    }

    try {
      await downloadReportWorkbook({
        sheetName: kind === 'donation' ? 'Donation' : 'Miscellaneous',
        headings: sevaReportHeadings,
        widths: sevaReportWidths,
        rows: filteredRows.map((row) => [
          row.receiptNumber,
          row.fullName,
          row.deityName,
          row.sevaName,
          paymentModeLabel(row.mode),
          row.amount,
          reportExcelDate(row.date),
          row.status ?? 'ACTIVE',
          row.cancellationReason ?? '',
          row.cancelledAt ? reportExcelDate(row.cancelledAt) : '',
        ]),
        currencyColumns: [5],
        totalColumn: 5,
        total: totals.total,
      }, `${kind}-report-${appliedFilters.fromDate}-to-${appliedFilters.toDate}.xlsx`)
    } catch (exportError) {
      setError(exportError instanceof Error ? `Unable to export report: ${exportError.message}` : 'Unable to export report.')
    }
  }

  const label = reportLabels[kind]

  return (
    <>
    <main className={`page coupon-report-page nitya-seva-report-page standard-report-page${kind === 'shashwatha' ? ' shashwatha-standard-report' : ''}`}>
      <p className="standard-report-print-temple">ಶ್ರೀ ಮಾರಿಯಮ್ಮ ದೇವಸ್ಥಾನ · Sri Mariyamma Temple</p>
      <div className="coupon-report-heading">
        <div>
          <span className="settings-eyebrow">REPORTS</span>
          <h1>{label.title}</h1>
          <p>{label.description}</p>
        </div>
      </div>
      <p className="standard-report-print-period">
        Receipt Date: {formatReportDate(appliedFilters.fromDate)} - {formatReportDate(appliedFilters.toDate)}
      </p>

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
                setSevaId('all')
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
              value={sevaId}
              disabled={loading}
              onChange={(event) => setSevaId(event.currentTarget.value)}
            >
              <option value="all">All</option>
              {availableSevas.map((seva) => (
                <option key={seva.id} value={seva.id}>{seva.name}</option>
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
          <button className="secondary-button" type="button" onClick={printReport}>
            <Printer size={15} /> Print / Save PDF
          </button>
          <button
            className="settings-primary-button"
            type="button"
            onClick={exportExcel}
            disabled={loading || filteredRows.length === 0}
          >
            <Download size={15} /> Excel
          </button>
        </div>
      </form>

      {error ? <p className="coupon-report-error" role="alert">{error}</p> : null}

      <section className="coupon-report-data-panel standard-report-primary">
        <div className="coupon-report-table-heading">
          <div>
            <h2>{label.title}</h2>
            <p>
              {filteredRows.length} {filteredRows.length === 1 ? 'record' : 'records'}
            </p>
          </div>
        </div>
        <div className="coupon-report-table-wrap">
          <table className="coupon-report-table nitya-seva-report-table">
            <thead>
              <tr>
                <th>Receipt No.</th>
                <th>Full Name</th>
                <th>Deity</th>
                <th>Seva</th>
                <th>Payment Type</th>
                <th>Amount (Rs.)</th>
                <th>Receipt Date</th>
                <th>Status</th>
                <th>Cancellation Reason</th>
                <th>Cancellation Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={11} className="coupon-report-empty">Loading report...</td></tr>
              ) : filteredRows.length === 0 ? (
                <tr><td colSpan={11} className="coupon-report-empty">No records found.</td></tr>
              ) : filteredRows.map((row) => (
                <tr key={row.id} className={row.status === 'CANCELLED' ? 'receipt-row-cancelled' : undefined}>
                  <td className="coupon-report-bill-number">{row.receiptNumber}</td>
                  <td>{row.fullName}</td>
                  <td>{row.deityName || '—'}</td>
                  <td>{row.sevaName}</td>
                  <td>{paymentModeLabel(row.mode)}</td>
                  <td className="coupon-report-amount">{formatRupees(row.amount)}</td>
                  <td>{formatReceiptDate(row.date)}</td>
                  <td>{row.status === 'CANCELLED'
                    ? <span className="receipt-status-cancelled">CANCELLED</span>
                    : <span>ACTIVE</span>}</td>
                  <td>{row.cancellationReason ?? '—'}</td>
                  <td>{row.cancelledAt ? formatReceiptDate(row.cancelledAt) : '—'}</td>
                  <td>
                    <div className="coupon-report-row-actions">
                      <button className="coupon-report-action" type="button" title="View" disabled><Eye size={14} /></button>
                      <button
                        className="coupon-report-action"
                        type="button"
                        title="Reprint"
                        aria-label={`Reprint ${row.receiptNumber}`}
                        onClick={() => reprintReceipt(row)}
                      ><Printer size={14} /></button>
                      <button
                        className="coupon-report-action coupon-report-cancel-action"
                        type="button"
                        title="Cancel"
                        disabled={row.status === 'CANCELLED' || cancellingId === row.id}
                        onClick={() => void cancelRecord(row)}
                      ><XCircle size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>GRAND TOTAL</td>
                <td className="coupon-report-amount">{formatRupees(totals.total)}</td>
                <td />
                <td />
                <td />
                <td />
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {kind === 'shashwatha' && (
        <section className="shashwatha-puja-date-report" aria-labelledby="shashwatha-puja-report-title">
          <header className="shashwatha-puja-report-heading">
            <div className="shashwatha-puja-report-icon" aria-hidden="true"><CalendarDays size={18} /></div>
            <div>
              <span className="settings-eyebrow">SCHEDULED SEVA</span>
              <h2 id="shashwatha-puja-report-title">Puja Date Report</h2>
              <p>Track scheduled Shashwatha Sevas by their performance date.</p>
            </div>
          </header>
          <p className="standard-report-print-period">
            Puja Date: {formatReportDate(appliedPujaDates.fromDate)} - {formatReportDate(appliedPujaDates.toDate)}
          </p>

          <form className="coupon-report-filter-panel shashwatha-puja-filter-panel" onSubmit={applyPujaDateFilters}>
            <div className="coupon-report-filter-grid shashwatha-puja-filter-grid">
              <label className="coupon-report-filter">
                <span>From Date <b aria-hidden="true">*</b></span>
                <input
                  type="date"
                  value={pujaFromDate}
                  required
                  onChange={(event) => {
                    setPujaFromDate(event.currentTarget.value)
                    setPujaDateFilterError('')
                  }}
                />
              </label>
              <label className="coupon-report-filter">
                <span>To Date <b aria-hidden="true">*</b></span>
                <input
                  type="date"
                  value={pujaToDate}
                  min={pujaFromDate || undefined}
                  required
                  onChange={(event) => {
                    setPujaToDate(event.currentTarget.value)
                    setPujaDateFilterError('')
                  }}
                />
              </label>
            </div>
            {pujaDateFilterError && <p className="coupon-report-error" role="alert">{pujaDateFilterError}</p>}
            <div className="coupon-report-filter-actions">
              <button
                className="settings-primary-button"
                type="submit"
                disabled={loading || !pujaFromDate || !pujaToDate}
              >
                <Search size={15} />
                Search
              </button>
              <button className="secondary-button" type="button" onClick={clearPujaDateFilters}>
                <RotateCcw size={14} />
                Clear
              </button>
              <button
                className="settings-primary-button"
                type="button"
                onClick={() => void exportPujaDateExcel()}
                disabled={loading || filteredPujaDateRows.length === 0}
              >
                <Download size={15} /> Excel
              </button>
            </div>
          </form>

          <section className="coupon-report-summary nitya-seva-report-summary">
            <div>
              <span>Total scheduled Shashwatha Sevas</span>
              <strong>{pujaDateTotals.scheduledQuantity}</strong>
            </div>
            <div>
              <span>Receipts</span>
              <strong>{new Set(activePujaDateRows.map((row) => row.receiptNumber)).size}</strong>
            </div>
            <div>
              <span>Devotees</span>
              <strong>{new Set(activePujaDateRows.map((row) => row.fullName)).size}</strong>
            </div>
            <div className="coupon-report-summary-total">
              <span>Total Amount</span>
              <strong>{formatRupees(pujaDateTotals.totalAmount)}</strong>
            </div>
          </section>

          <section className="coupon-report-data-panel">
            <div className="coupon-report-table-heading">
              <div>
                <h2>Scheduled Sevas</h2>
                <p>
                  {filteredPujaDateRows.length} {filteredPujaDateRows.length === 1 ? 'record' : 'records'}
                </p>
              </div>
            </div>
            <div className="coupon-report-table-wrap">
              <table className="coupon-report-table nitya-seva-report-table">
                <thead>
                  <tr>
                    <th>Receipt Number</th>
                    <th>Full Name</th>
                    <th>Deity</th>
                    <th>Seva Name</th>
                    <th>Puja Date</th>
                    <th>Payment Type</th>
                    <th>Amount</th>
                    <th>Receipt Date</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan={9} className="coupon-report-empty">Loading report...</td></tr>
                  ) : filteredPujaDateRows.length === 0 ? (
                    <tr><td colSpan={9} className="coupon-report-empty">No records found.</td></tr>
                  ) : filteredPujaDateRows.map((row) => (
                    <tr key={row.id} className={row.status === 'CANCELLED' ? 'receipt-row-cancelled' : undefined}>
                      <td className="coupon-report-bill-number">{row.receiptNumber}</td>
                      <td>{row.fullName}</td>
                      <td>{row.deityName || '—'}</td>
                      <td>{row.sevaName}</td>
                      <td>{formatPujaDate(row.pujaDate)}</td>
                      <td>{paymentModeLabel(row.mode)}</td>
                      <td className="coupon-report-amount">{formatRupees(row.amount)}</td>
                      <td>{formatReceiptDate(row.receiptDate)}</td>
                      <td>{row.status === 'CANCELLED'
                        ? <span className="receipt-status-cancelled">CANCELLED</span>
                        : <span>ACTIVE</span>}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={6}>GRAND TOTAL</td>
                    <td className="coupon-report-amount">{formatRupees(pujaDateTotals.totalAmount)}</td>
                    <td />
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </section>
      )}
    </main>
    {printReceipt && (
      <div className="nitya-seva-print-container" aria-hidden="true">
        {printReceipt.kind === 'shashwatha' ? (
          <NityaSevaReceipt booking={printReceipt.record} title="Shashwatha Seva Receipt" />
        ) : printReceipt.kind === 'donation' ? (
          <DonationReceipt booking={printReceipt.record} />
        ) : (
          <MiscellaneousReceiptPaper receipt={printReceipt.record} />
        )}
      </div>
    )}
    </>
  )
}
