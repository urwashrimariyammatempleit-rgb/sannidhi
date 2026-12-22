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
import { formatRupees } from '@/utils/currency'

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

  function exportExcel() {
    if (!report) return
    const escape = (value: string | number) =>
      `"${String(value).replace(/"/g, '""')}"`
    const heading = ['Module Name', 'Receipt No From', 'Receipt No To', 'Cash (Rs.)', 'Cheque (Rs.)', 'Online (Rs.)', 'POS (Rs.)', 'UPI (Rs.)', 'Amount (Rs.)']
    const lines = [
      heading.map(escape).join(','),
      ...report.rows.map((row) => [
        row.name, row.receiptFrom, row.receiptTo, row.cash.toFixed(2),
        row.cheque.toFixed(2), row.online.toFixed(2), row.pos.toFixed(2),
        row.upi.toFixed(2), row.amount.toFixed(2),
      ].map(escape).join(',')),
      ['GRAND TOTAL', '', '', report.grandTotal.cash.toFixed(2),
        report.grandTotal.cheque.toFixed(2), report.grandTotal.online.toFixed(2),
        report.grandTotal.pos.toFixed(2), report.grandTotal.upi.toFixed(2),
        report.grandTotal.amount.toFixed(2)].map(escape).join(','),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `income-report-${appliedFilters.fromDate}-to-${appliedFilters.toDate}.csv`
    link.click()
    URL.revokeObjectURL(url)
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
            <label><span>Payment Mode</span><select value={mode} onChange={(event) => setMode(event.target.value)}><option value="all">All Modes</option><option value="cash">Cash</option><option value="cheque">Cheque</option><option value="online">Online</option><option value="pos">POS</option><option value="upi">UPI</option></select></label>
            {report?.isAdmin && (
              <label><span>User</span><select value={userId} onChange={(event) => setUserId(event.target.value)}><option value="all">All Users</option>{report.users.map((staff) => <option key={staff.id} value={staff.id}>{staff.name}</option>)}</select></label>
            )}
            <button className="dashboard-search-button" type="submit" disabled={loading}><Search size={16} aria-hidden="true" /> Search</button>
          </form>
          {error ? <p className="dashboard-income-error" role="alert">{error}</p> : null}
          <div className="dashboard-income-table-wrap">
            <table className="dashboard-income-table">
              <thead><tr><th>Module Name</th><th>Receipt No From</th><th>Receipt No To</th><th>Cash (Rs.)</th><th>Cheque (Rs.)</th><th>Online (Rs.)</th><th>POS (Rs.)</th><th>UPI (Rs.)</th><th>Amount (Rs.)</th></tr></thead>
              <tbody>
                {loading ? <tr><td colSpan={9} className="dashboard-income-empty">Loading...</td></tr> : report?.rows.map((row) => (
                  <tr key={row.module}><td>{row.name}</td><td>{row.receiptFrom}</td><td>{row.receiptTo}</td><td>{formatRupees(row.cash)}</td><td>{formatRupees(row.cheque)}</td><td>{formatRupees(row.online)}</td><td>{formatRupees(row.pos)}</td><td>{formatRupees(row.upi)}</td><td>{formatRupees(row.amount)}</td></tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={3}>GRAND TOTAL</td><td>{formatRupees(report?.grandTotal.cash ?? 0)}</td><td>{formatRupees(report?.grandTotal.cheque ?? 0)}</td><td>{formatRupees(report?.grandTotal.online ?? 0)}</td><td>{formatRupees(report?.grandTotal.pos ?? 0)}</td><td>{formatRupees(report?.grandTotal.upi ?? 0)}</td><td>{formatRupees(report?.grandTotal.amount ?? 0)}</td></tr></tfoot>
            </table>
          </div>
          <div className="dashboard-income-actions">
            <button type="button" onClick={() => window.print()}><Printer size={14} /> Print</button>
            <button type="button" onClick={exportExcel} disabled={loading || !report}><Download size={14} /> Excel</button>
          </div>
        </section>
      </div>
    </main>
  )
}
