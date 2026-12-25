'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Download,
  Printer,
  Search,
  ShoppingBag,
} from 'lucide-react'
import Link from 'next/link'
import { useAuth } from '@/components/AuthProvider'
import { otherModules, sevaModules } from '@/lib/modules'
import { getDashboardIncome, type DashboardIncomeResult } from '@/services/dashboard'
import { downloadReportWorkbook, reportExcelDate } from '@/utils/sevaReportExcel'
import { formatRupees } from '@/utils/currency'

const paymentModes = [
  { key: 'cash', label: 'Cash' },
  { key: 'cheque', label: 'Cheque' },
  { key: 'online', label: 'Online' },
  { key: 'pos', label: 'POS' },
  { key: 'upi', label: 'UPI' },
  { key: 'other', label: 'Other / legacy' },
] as const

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

export default function DashboardView() {
  const { canAccess } = useAuth()
  const [today] = useState(() => templeDateKey(new Date().toISOString()))
  const [fromDate, setFromDate] = useState(today)
  const [toDate, setToDate] = useState(today)
  const [mode, setMode] = useState('all')
  const [userId, setUserId] = useState('all')
  const [appliedFilters, setAppliedFilters] = useState({
    fromDate: today,
    toDate: today,
    mode: 'all',
    userId: 'all',
  })
  const [report, setReport] = useState<DashboardIncomeResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getDashboardIncome(appliedFilters)
      .then((result) => {
        if (!active) return
        setReport(result)
        if (!result.isAdmin) setUserId(result.staffUserId ?? 'all')
        setLoading(false)
        setError('')
      })
      .catch((requestError: unknown) => {
        if (!active) return
        setError(requestError instanceof Error ? requestError.message : 'Unable to load income report.')
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [appliedFilters])

  const availableSevaModules = useMemo(
    () => sevaModules.filter((module) => canAccess(module.path.slice(1))),
    [canAccess],
  )
  const availableOtherModules = useMemo(
    () => otherModules.filter((module) => canAccess(module.path.slice(1))),
    [canAccess],
  )

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!fromDate || !toDate || toDate < fromDate) return
    setLoading(true)
    setAppliedFilters({
      fromDate,
      toDate,
      mode,
      userId: report?.isAdmin ? userId : (report?.staffUserId ?? 'all'),
    })
  }

  async function exportExcel() {
    if (!report) return
    setExporting(true)
    setError('')
    try {
      const selectedUserName = report.users.find((user) => user.id === appliedFilters.userId)?.name
      const filterSummary = [
        { label: 'From Date', value: reportExcelDate(appliedFilters.fromDate) },
        { label: 'To Date', value: reportExcelDate(appliedFilters.toDate) },
        {
          label: 'Payment Mode',
          value: paymentModes.find((item) => item.key === appliedFilters.mode)?.label ?? 'All Modes',
        },
        {
          label: 'User',
          value: report.isAdmin
            ? selectedUserName ?? 'All Users'
            : 'Current staff only',
        },
      ]

      const summaryColumns = [
        'Module',
        'Receipt Count',
        'Receipt From',
        'Receipt To',
        'Cash (Rs.)',
        'Cheque (Rs.)',
        'Online (Rs.)',
        'POS (Rs.)',
        'UPI (Rs.)',
        'Other (Rs.)',
        'Total (Rs.)',
      ]
      const summaryTotals = {
        1: report.details.length,
        4: report.grandTotal.cash,
        5: report.grandTotal.cheque,
        6: report.grandTotal.online,
        7: report.grandTotal.pos,
        8: report.grandTotal.upi,
        9: report.grandTotal.other,
      }

      const paymentSummaryRows = paymentModes.map(({ key, label }) => {
        const paymentDetails = report.details.filter((detail) =>
          label === 'Other / legacy'
            ? !['Cash', 'Cheque', 'Online', 'POS', 'UPI'].includes(detail.paymentMode)
            : detail.paymentMode === label,
        )
        return [
          label,
          paymentDetails.length,
          report.grandTotal[key],
        ]
      })

      const receiptDetails = [...report.details]
        .sort((left, right) =>
          left.createdAt.localeCompare(right.createdAt) ||
          left.receiptNumber.localeCompare(right.receiptNumber, undefined, { numeric: true }),
        )
        .map((detail) => [
          reportExcelDate(detail.createdAt),
          new Intl.DateTimeFormat('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
            timeZone: 'Asia/Kolkata',
          }).format(new Date(detail.createdAt)),
          detail.moduleName,
          detail.receiptNumber || '',
          detail.paymentMode,
          detail.amount,
          detail.enteredBy === 'Not recorded' ? '' : detail.enteredBy,
        ])

      await downloadReportWorkbook({
        sheetName: 'Income Summary',
        headings: summaryColumns,
        widths: [23, 14, 24, 24, 16, 16, 16, 14, 14, 16, 17],
        rows: report.rows.map((row) => [
          row.name,
          row.receiptCount,
          row.receiptFrom === '—' ? '' : row.receiptFrom,
          row.receiptTo === '—' ? '' : row.receiptTo,
          row.cash,
          row.cheque,
          row.online,
          row.pos,
          row.upi,
          row.other,
          row.amount,
        ]),
        currencyColumns: [4, 5, 6, 7, 8, 9, 10],
        totalColumn: 10,
        total: report.grandTotal.amount,
        totals: summaryTotals,
        summaryRows: filterSummary,
      }, `income-report-${appliedFilters.fromDate}-to-${appliedFilters.toDate}.xlsx`, [
        {
          sheetName: 'Payment Summary',
          headings: ['Payment Mode', 'Receipt Count', 'Amount (Rs.)'],
          widths: [28, 18, 22],
          rows: paymentSummaryRows,
          currencyColumns: [2],
          totalColumn: 2,
          total: report.grandTotal.amount,
          totals: { 1: report.details.length },
          summaryRows: filterSummary,
        },
        {
          sheetName: 'Receipt Details',
          headings: ['Receipt Date', 'Receipt Time (IST)', 'Module', 'Receipt Number', 'Payment Mode', 'Amount (Rs.)', 'Entered By'],
          widths: [16, 18, 22, 24, 21, 18, 24],
          rows: receiptDetails,
          currencyColumns: [5],
          totalColumn: 5,
          total: report.grandTotal.amount,
          summaryRows: filterSummary,
        },
      ])
    } catch (exportError) {
      setError(exportError instanceof Error ? `Unable to export report: ${exportError.message}` : 'Unable to export report.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <main className="page dashboard-page">
      <div className="dashboard-two-column">
        <div className="dashboard-left">
          <section className="dashboard-module-card">
            <div className="dashboard-section-heading">
              <h2>Seva Booking</h2>
              <p>Access booking and receipt services</p>
            </div>
            <div className="dashboard-seva-grid">
              {availableSevaModules.map((module) => {
                const Icon = module.icon
                return (
                  <Link key={module.path} className="dashboard-module-button" href={module.path}>
                    <span className="dashboard-module-icon"><Icon size={19} aria-hidden="true" /></span>
                    <span>{module.name}</span>
                  </Link>
                )
              })}
              {canAccess('coupons') && (
                <Link className="dashboard-module-button" href="/coupons/sales">
                  <span className="dashboard-module-icon"><ShoppingBag size={19} aria-hidden="true" /></span>
                  <span>SALES</span>
                </Link>
              )}
            </div>
          </section>

          <section className="dashboard-module-card">
            <div className="dashboard-section-heading">
              <h2>Other Modules</h2>
              <p>Reports, administration and bookings</p>
            </div>
            <div className="dashboard-other-grid">
              {availableOtherModules.map((module) => {
                const Icon = module.icon
                return (
                  <Link key={module.path} className="dashboard-module-button" href={module.path}>
                    <span className="dashboard-module-icon"><Icon size={19} aria-hidden="true" /></span>
                    <span>{module.name}</span>
                  </Link>
                )
              })}
            </div>
          </section>
        </div>

        <section className="dashboard-income-card">
          <div className="dashboard-income-heading">
            <div className="dashboard-section-heading">
              <h2>Total Income Report</h2>
              <p>View collections by module and payment mode</p>
            </div>
            <div className="dashboard-income-toggle">
              <span className="active">Income</span>
            </div>
          </div>
          <form className="dashboard-income-filters" onSubmit={applyFilters}>
            <label><span>From Date</span><input type="date" value={fromDate} required onChange={(event) => setFromDate(event.target.value)} /></label>
            <label><span>To Date</span><input type="date" value={toDate} min={fromDate} required onChange={(event) => setToDate(event.target.value)} /></label>
            <label><span>Payment Mode</span><select value={mode} onChange={(event) => setMode(event.target.value)}><option value="all">All Modes</option>{paymentModes.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
            {report?.isAdmin && (
              <label><span>User</span><select value={userId} onChange={(event) => setUserId(event.target.value)}><option value="all">All Users</option>{report.users.map((staff) => <option key={staff.id} value={staff.id}>{staff.name}</option>)}</select></label>
            )}
            <button className="dashboard-search-button" type="submit" disabled={loading}><Search size={16} aria-hidden="true" /> Search</button>
          </form>
          {error ? <p className="dashboard-income-error" role="alert">{error}</p> : null}
          <div className="dashboard-income-table-wrap">
            <table className="dashboard-income-table">
              <thead><tr><th>Module Name</th><th>Receipts</th><th>Receipt No From</th><th>Receipt No To</th><th>Cash (Rs.)</th><th>Cheque (Rs.)</th><th>Online (Rs.)</th><th>POS (Rs.)</th><th>UPI (Rs.)</th><th>Other (Rs.)</th><th>Amount (Rs.)</th></tr></thead>
              <tbody>
                {loading ? <tr><td colSpan={11} className="dashboard-income-empty">Loading...</td></tr> : report?.rows.map((row) => (
                  <tr key={row.module}><td>{row.name}</td><td>{row.receiptCount}</td><td>{row.receiptFrom}</td><td>{row.receiptTo}</td><td>{formatRupees(row.cash)}</td><td>{formatRupees(row.cheque)}</td><td>{formatRupees(row.online)}</td><td>{formatRupees(row.pos)}</td><td>{formatRupees(row.upi)}</td><td>{formatRupees(row.other)}</td><td>{formatRupees(row.amount)}</td></tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={4}>GRAND TOTAL</td><td>{formatRupees(report?.grandTotal.cash ?? 0)}</td><td>{formatRupees(report?.grandTotal.cheque ?? 0)}</td><td>{formatRupees(report?.grandTotal.online ?? 0)}</td><td>{formatRupees(report?.grandTotal.pos ?? 0)}</td><td>{formatRupees(report?.grandTotal.upi ?? 0)}</td><td>{formatRupees(report?.grandTotal.other ?? 0)}</td><td>{formatRupees(report?.grandTotal.amount ?? 0)}</td></tr></tfoot>
            </table>
          </div>
          <div className="dashboard-income-actions">
            <button type="button" onClick={() => window.print()}><Printer size={14} /> Print</button>
            <button type="button" onClick={() => void exportExcel()} disabled={loading || exporting || !report}><Download size={14} /> {exporting ? 'Exporting…' : 'Excel'}</button>
          </div>
        </section>
      </div>
    </main>
  )
}
