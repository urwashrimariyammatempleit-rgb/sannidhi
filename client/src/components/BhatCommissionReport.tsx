'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Download, Printer, RotateCcw, Search } from 'lucide-react'
import { getCouponTransactions, getCoupons } from '@/services/coupons'
import { getDeities } from '@/services/deities'
import { getNityaSevaBookingsForReport } from '@/services/nityaSevaBooking'
import { getNityaSevas } from '@/services/nityaSevas'
import { getShashwathaSevaBookingsForReport } from '@/services/shashwathaSevaBooking'
import { getShashwathaSevas } from '@/services/shashwathaSevas'
import type { Coupon } from '@/types/coupon'
import type { CouponTransaction } from '@/types/couponTransaction'
import type { Deity } from '@/types/deity'
import type { NityaSeva } from '@/types/nityaSeva'
import type { NityaSevaBooking } from '@/types/nityaSevaBooking'
import type { ShashwathaSeva } from '@/types/shashwathaSeva'
import type { ShashwathaSevaBooking } from '@/types/shashwathaSevaBooking'
import { formatRupees } from '@/utils/currency'
import { downloadReportWorkbook, reportExcelDate } from '@/utils/sevaReportExcel'

type CommissionRow = {
  id: string
  receiptNumber: string
  receiptDate: string
  devoteeName: string
  deityId: string
  deityName: string
  sevaId: string
  sevaName: string
  quantity: number
  configuredCommission: number
  commissionAmount: number
  source: 'Nitya Seva' | 'Shashwatha Seva' | 'Coupons'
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
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (!Number.isFinite(date.getTime())) return value
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(date)
}

function devoteeName(sevedar: { firstName: string; lastName: string }): string {
  return `${sevedar.firstName} ${sevedar.lastName}`.trim() || '—'
}

function nityaRows(
  bookings: NityaSevaBooking[],
  masters: NityaSeva[],
): CommissionRow[] {
  return bookings.filter((booking) => booking.status !== 'CANCELLED').flatMap((booking) =>
    booking.items.map((item) => {
      const master = masters.find((candidate) => candidate.id === item.nityaSevaId)
      const configuredCommission = master?.bhatSevaPayment ?? 0
      return {
        id: `${booking.id}-${item.id}`,
        receiptNumber: booking.receiptNumber,
        receiptDate: booking.createdAt,
        devoteeName: devoteeName(booking.sevedar),
        deityId: item.deityId,
        deityName: item.deityName,
        sevaId: `nitya:${item.nityaSevaId}`,
        sevaName: item.sevaName,
        quantity: item.quantity,
        configuredCommission,
        commissionAmount: configuredCommission * item.quantity,
        source: 'Nitya Seva' as const,
      }
    }),
  )
}

function shashwathaRows(
  bookings: ShashwathaSevaBooking[],
  masters: ShashwathaSeva[],
): CommissionRow[] {
  return bookings.filter((booking) => booking.status !== 'CANCELLED').flatMap((booking) =>
    booking.items.map((item) => {
      const master = masters.find((candidate) => candidate.id === item.shashwathaSevaId)
      const configuredCommission = master?.bhatSevaPayment ?? 0
      return {
        id: `${booking.id}-${item.id}`,
        receiptNumber: booking.receiptNumber,
        receiptDate: booking.createdAt,
        devoteeName: devoteeName(booking.sevedar),
        deityId: item.deityId,
        deityName: item.deityName,
        sevaId: `shashwatha:${item.shashwathaSevaId}`,
        sevaName: item.sevaName,
        quantity: item.quantity,
        configuredCommission,
        commissionAmount: configuredCommission * item.quantity,
        source: 'Shashwatha Seva' as const,
      }
    }),
  )
}

function couponRows(
  transactions: CouponTransaction[],
  masters: Coupon[],
): CommissionRow[] {
  return transactions
    .filter((transaction) => transaction.status !== 'CANCELLED')
    .flatMap((transaction) =>
      transaction.items.map((item) => {
        const master = masters.find((candidate) => candidate.id === item.couponId)
        const configuredCommission = master?.bhatSevaPaymentRupees ?? 0
        return {
          id: `${transaction.id}-${item.couponId}`,
          receiptNumber: transaction.receiptNumber,
          receiptDate: transaction.createdAt,
          devoteeName: '—',
          deityId: master?.deityId ?? '',
          deityName: master?.deityName ?? '',
          sevaId: `coupons:${item.couponId}`,
          sevaName: item.couponName,
          quantity: item.quantity,
          configuredCommission,
          commissionAmount: configuredCommission * item.quantity,
          source: 'Coupons' as const,
        }
      }),
    )
}

export default function BhatCommissionReport() {
  const [today] = useState(() => templeDateKey(new Date().toISOString()))
  const [fromDate, setFromDate] = useState(today)
  const [toDate, setToDate] = useState(today)
  const [deityId, setDeityId] = useState('all')
  const [sevaId, setSevaId] = useState('all')
  const [appliedFilters, setAppliedFilters] = useState({
    fromDate: today,
    toDate: today,
    deityId: 'all',
    sevaId: 'all',
  })
  const [rows, setRows] = useState<CommissionRow[]>([])
  const [deities, setDeities] = useState<Deity[]>([])
  const [nityaMasters, setNityaMasters] = useState<NityaSeva[]>([])
  const [shashwathaMasters, setShashwathaMasters] = useState<ShashwathaSeva[]>([])
  const [couponMasters, setCouponMasters] = useState<Coupon[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filterError, setFilterError] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([
      getDeities(),
      getNityaSevas(),
      getShashwathaSevas(),
      getCoupons(false),
      getNityaSevaBookingsForReport(),
      getShashwathaSevaBookingsForReport(),
      getCouponTransactions(),
    ])
      .then(([
        loadedDeities,
        loadedNityaMasters,
        loadedShashwathaMasters,
        loadedCouponMasters,
        nityaBookings,
        shashwathaBookings,
        couponTransactions,
      ]) => {
        if (!active) return
        setDeities(loadedDeities)
        setNityaMasters(loadedNityaMasters)
        setShashwathaMasters(loadedShashwathaMasters)
        setCouponMasters(loadedCouponMasters)
        setRows([
          ...nityaRows(nityaBookings, loadedNityaMasters),
          ...shashwathaRows(shashwathaBookings, loadedShashwathaMasters),
          ...couponRows(couponTransactions, loadedCouponMasters),
        ])
        setLoading(false)
      })
      .catch((requestError: unknown) => {
        if (!active) return
        setError(requestError instanceof Error ? requestError.message : 'Unable to load commission report.')
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const availableSevas = useMemo(() => {
    const options = [
      ...nityaMasters
        .filter((master) => deityId === 'all' || master.deityId === deityId)
        .map((master) => ({ id: `nitya:${master.id}`, name: master.sevaName })),
      ...shashwathaMasters
        .filter((master) => deityId === 'all' || master.deityId === deityId)
        .map((master) => ({ id: `shashwatha:${master.id}`, name: master.sevaName })),
      ...couponMasters
        .filter((master) => deityId === 'all' || master.deityId === deityId)
        .map((master) => ({ id: `coupons:${master.id}`, name: master.nameKn })),
    ]
    const unique = new Map(options.map((option) => [option.id, option]))
    return [...unique.values()].sort((left, right) => left.name.localeCompare(right.name))
  }, [couponMasters, deityId, nityaMasters, shashwathaMasters])

  const filteredRows = useMemo(() =>
    rows.filter((row) => {
      const date = templeDateKey(row.receiptDate)
      if (!date || date < appliedFilters.fromDate || date > appliedFilters.toDate) return false
      if (appliedFilters.deityId !== 'all' && row.deityId !== appliedFilters.deityId) return false
      if (appliedFilters.sevaId !== 'all' && row.sevaId !== appliedFilters.sevaId) return false
      return true
    }),
  [appliedFilters, rows])

  const totalCommission = useMemo(
    () => filteredRows.reduce((total, row) => total + row.commissionAmount, 0),
    [filteredRows],
  )
  const appliedDeityName = appliedFilters.deityId === 'all'
    ? 'All'
    : deities.find((deity) => deity.id === appliedFilters.deityId)?.name ?? 'Selected deity'
  const appliedSevaName = useMemo(() => {
    if (appliedFilters.sevaId === 'all') return 'All'
    const [source, id] = appliedFilters.sevaId.split(':', 2)
    if (source === 'nitya') return nityaMasters.find((master) => master.id === id)?.sevaName ?? 'Selected seva'
    if (source === 'shashwatha') {
      return shashwathaMasters.find((master) => master.id === id)?.sevaName ?? 'Selected seva'
    }
    if (source === 'coupons') return couponMasters.find((master) => master.id === id)?.nameKn ?? 'Selected seva'
    return 'Selected seva'
  }, [appliedFilters.sevaId, couponMasters, nityaMasters, shashwathaMasters])

  function printReport() {
    document.body.classList.add('bhat-commission-report-printing')
    try {
      window.print()
    } finally {
      document.body.classList.remove('bhat-commission-report-printing')
    }
  }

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

  function clearFilters() {
    setFromDate(today)
    setToDate(today)
    setDeityId('all')
    setSevaId('all')
    setFilterError('')
    setAppliedFilters({ fromDate: today, toDate: today, deityId: 'all', sevaId: 'all' })
  }

  async function exportExcel() {
    try {
      await downloadReportWorkbook({
        sheetName: 'Bhat Commission',
        headings: [
          'Receipt Number', 'Receipt Date', 'Source', 'Deity', 'Seva Name',
          'Devotee Name', 'Quantity', 'Configured Commission', 'Commission Amount (Rs.)',
        ],
        widths: [22, 18, 22, 24, 36, 24, 14, 25, 27],
        summaryRows: [
          {
            label: 'Report Period',
            value: `${formatReportDate(appliedFilters.fromDate)} - ${formatReportDate(appliedFilters.toDate)}`,
          },
          { label: 'Deity', value: appliedDeityName },
          { label: 'Seva', value: appliedSevaName },
          { label: 'Receipt Count', value: filteredRows.length },
          { label: 'Total Commission', value: totalCommission, currency: true },
        ],
        rows: filteredRows.map((row) => [
          row.receiptNumber,
          reportExcelDate(row.receiptDate),
          row.source,
          row.deityName || '—',
          row.sevaName,
          row.devoteeName,
          row.quantity,
          row.configuredCommission,
          row.commissionAmount,
        ]),
        currencyColumns: [7, 8],
        totalColumn: 8,
        total: totalCommission,
      }, `bhat-commission-${appliedFilters.fromDate}-to-${appliedFilters.toDate}.xlsx`)
    } catch (exportError) {
      setError(exportError instanceof Error ? `Unable to export report: ${exportError.message}` : 'Unable to export report.')
    }
  }

  return (
    <main className="page coupon-report-page nitya-seva-report-page bhat-commission-report">
      <div className="coupon-report-heading">
        <div>
          <span className="settings-eyebrow">REPORTS</span>
          <h1>Bhat Commission Report</h1>
          <p>Calculate payable Bhat commission from existing Seva and Coupon master configurations.</p>
        </div>
      </div>
      <p className="bhat-commission-print-temple">ಶ್ರೀ ಮಾರಿಯಮ್ಮ ದೇವಸ್ಥಾನ · Sri Mariyamma Temple</p>
      <p className="bhat-commission-print-period">
        Period: {formatReportDate(appliedFilters.fromDate)} - {formatReportDate(appliedFilters.toDate)}
        {' · '}Deity: {appliedDeityName} · Seva: {appliedSevaName}
      </p>

      <form className="coupon-report-filter-panel" onSubmit={applyFilters}>
        <div className="coupon-report-filter-grid nitya-seva-report-filter-grid">
          <label className="coupon-report-filter">
            <span>From Date <b aria-hidden="true">*</b></span>
            <input type="date" value={fromDate} required onChange={(event) => {
              setFromDate(event.currentTarget.value)
              setFilterError('')
            }} />
          </label>
          <label className="coupon-report-filter">
            <span>To Date <b aria-hidden="true">*</b></span>
            <input type="date" value={toDate} min={fromDate || undefined} required onChange={(event) => {
              setToDate(event.currentTarget.value)
              setFilterError('')
            }} />
          </label>
          <label className="coupon-report-filter">
            <span>Select Deity</span>
            <select value={deityId} disabled={loading} onChange={(event) => {
              setDeityId(event.currentTarget.value)
              setSevaId('all')
            }}>
              <option value="all">All</option>
              {deities.map((deity) => (
                <option key={deity.id} value={deity.id}>{deity.name}</option>
              ))}
            </select>
          </label>
          <label className="coupon-report-filter">
            <span>Select Seva</span>
            <select value={sevaId} disabled={loading} onChange={(event) => setSevaId(event.currentTarget.value)}>
              <option value="all">All</option>
              {availableSevas.map((seva) => (
                <option key={seva.id} value={seva.id}>{seva.name}</option>
              ))}
            </select>
          </label>
        </div>
        {filterError && <p className="coupon-report-error" role="alert">{filterError}</p>}
        <div className="coupon-report-filter-actions">
          <button className="settings-primary-button" type="submit" disabled={loading || !fromDate || !toDate}>
            <Search size={15} /> Search
          </button>
          <button className="secondary-button" type="button" onClick={clearFilters}>
            <RotateCcw size={14} /> Clear
          </button>
          <button
            className="secondary-button"
            type="button"
            onClick={printReport}
            disabled={loading || filteredRows.length === 0}
          >
            <Printer size={15} /> Print / Save PDF
          </button>
          <button className="settings-primary-button" type="button" onClick={exportExcel} disabled={loading || filteredRows.length === 0}>
            <Download size={15} /> Excel
          </button>
        </div>
      </form>

      {error ? <p className="coupon-report-error" role="alert">{error}</p> : null}

      <section className="bhat-commission-summary" aria-label="Commission summary">
        <div><span>Total Commission</span><strong>{formatRupees(totalCommission)}</strong></div>
        <div><span>Receipts</span><strong>{filteredRows.length}</strong></div>
      </section>

      <section className="coupon-report-data-panel">
        <div className="coupon-report-table-heading">
          <div>
            <h2>Commission Details</h2>
            <p>All rows use the current master commission configuration.</p>
          </div>
        </div>
        <div className="coupon-report-table-wrap">
          <table className="coupon-report-table nitya-seva-report-table">
            <thead>
              <tr>
                <th>Receipt Number</th>
                <th>Receipt Date</th>
                <th>Source</th>
                <th>Deity</th>
                <th>Seva Name</th>
                <th>Devotee Name</th>
                <th>Qty</th>
                <th>Configured Commission</th>
                <th>Commission Amount</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} className="coupon-report-empty">Loading commission records...</td></tr>
              ) : filteredRows.length === 0 ? (
                <tr><td colSpan={9} className="coupon-report-empty">No commission records found.</td></tr>
              ) : filteredRows.map((row) => (
                <tr key={row.id}>
                  <td className="coupon-report-bill-number">{row.receiptNumber}</td>
                  <td>{formatReceiptDate(row.receiptDate)}</td>
                  <td>{row.source}</td>
                  <td>{row.deityName || '—'}</td>
                  <td>{row.sevaName}</td>
                  <td>{row.devoteeName}</td>
                  <td>{row.quantity}</td>
                  <td className="coupon-report-amount">{formatRupees(row.configuredCommission)}</td>
                  <td className="coupon-report-amount">{formatRupees(row.commissionAmount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={8}>TOTAL COMMISSION</td>
                <td className="coupon-report-amount">{formatRupees(totalCommission)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </main>
  )
}
