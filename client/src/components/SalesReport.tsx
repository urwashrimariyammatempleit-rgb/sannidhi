'use client'

import { useMemo, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { Download, Eye, Printer, RotateCcw, Search, XCircle } from 'lucide-react'
import SalesReceipt from '@/components/SalesReceipt'
import SalesThermalReceipt from '@/components/SalesThermalReceipt'
import { getSalesTransactions } from '@/services/sales'
import type { SalesTransaction } from '@/types/sales'
import { formatRupees } from '@/utils/currency'
import { downloadReportWorkbook, reportExcelDate } from '@/utils/sevaReportExcel'
import { cancelReceipt } from '@/services/receiptCancellation'
import { printThermalReceipt } from '@/utils/thermalPrint'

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
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value))
}

function formatReportDate(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`)
  if (!Number.isFinite(date.getTime())) return value
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(date)
}

export default function SalesReport() {
  const [defaultDate] = useState(() => templeDateKey(new Date().toISOString()))
  const [fromDate, setFromDate] = useState(defaultDate)
  const [toDate, setToDate] = useState(defaultDate)
  const [applied, setApplied] = useState<{ from: string; to: string } | null>(null)
  const [transactions, setTransactions] = useState<SalesTransaction[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [searchText, setSearchText] = useState('')
  const [printReceipt, setPrintReceipt] = useState<SalesTransaction | null>(null)
  const [viewReceipt, setViewReceipt] = useState<SalesTransaction | null>(null)
  const [cancellingId, setCancellingId] = useState<string | null>(null)

  const rows = useMemo(() => {
    if (!transactions || !applied) return []
    const search = searchText.trim().toLocaleLowerCase()
    return transactions.filter((transaction) => {
      const date = templeDateKey(transaction.createdAt)
      const text = [
        transaction.receiptNumber,
        transaction.paymentMethod,
        ...transaction.items.map((item) => item.itemName),
      ]
        .join(' ')
        .toLocaleLowerCase()
      return (
        date >= applied.from &&
        date <= applied.to &&
        (search === '' || text.includes(search))
      )
    })
  }, [applied, searchText, transactions])

  const sum = (pick: (transaction: SalesTransaction) => number, method?: 'cash' | 'upi') =>
    Math.round(
      rows
        .filter((transaction) => transaction.status !== 'CANCELLED')
        .filter((transaction) => !method || transaction.paymentMethod === method)
        .reduce((total, transaction) => total + pick(transaction), 0) * 100,
    ) / 100

  const cancelledTransactionCount = rows.filter((transaction) => transaction.status === 'CANCELLED').length
  const activeSalesQuantity = rows
    .filter((transaction) => transaction.status !== 'CANCELLED')
    .reduce((total, transaction) =>
      total + transaction.items.reduce((quantity, item) => quantity + item.quantity, 0), 0)

  function printReport() {
    document.body.classList.add('sales-report-printing')
    try {
      window.print()
    } finally {
      document.body.classList.remove('sales-report-printing')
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
    try {
      setTransactions(await getSalesTransactions())
      setApplied({ from: fromDate, to: toDate })
    } catch (requestError) {
      setTransactions(null)
      setApplied(null)
      setError(
        requestError instanceof Error ? requestError.message : 'Unable to load sales transactions.',
      )
    } finally {
      setLoading(false)
    }
  }

  function clearReport() {
    setFromDate('')
    setToDate('')
    setApplied(null)
    setTransactions(null)
    setSearchText('')
    setError('')
  }

  async function cancelTransaction(transaction: SalesTransaction) {
    if (transaction.status === 'CANCELLED') return
    if (!window.confirm('Are you sure you want to cancel this receipt? This action will mark the receipt as cancelled.')) return
    const reason = window.prompt('Cancellation reason (optional):', '') ?? ''
    setCancellingId(transaction.id)
    try {
      await cancelReceipt('sales', transaction.id, reason)
      setTransactions((current) =>
        current?.map((record) =>
          record.id === transaction.id ? { ...record, status: 'CANCELLED' } : record,
        ) ?? null,
      )
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to cancel Sales transaction.')
    } finally {
      setCancellingId(null)
    }
  }

  function printTransaction(transaction: SalesTransaction) {
    flushSync(() => setPrintReceipt(transaction))
    const receiptElement = document.querySelector<HTMLElement>(
      '.sales-thermal-receipt-print-container .coupon-receipt-print',
    )
    if (!printThermalReceipt(receiptElement)) setError('Unable to open the thermal receipt print preview.')
    flushSync(() => setPrintReceipt(null))
  }

  async function exportExcel() {
    const filters = applied
    if (!filters) return
    try {
      await downloadReportWorkbook({
        sheetName: 'Sales',
        headings: [
          'Sales Bill No.', 'Item Details', 'Taxable (Rs.)', 'GST (Rs.)',
          'Total (Rs.)', 'Payment', 'Receipt Date', 'Status',
          'Cancellation Reason', 'Cancellation Date',
        ],
        widths: [23, 52, 18, 18, 18, 22, 22, 16, 32, 22],
        rows: rows.map((transaction) => [
          transaction.receiptNumber,
          transaction.items.map((item) =>
            `${item.itemName}: ${item.quantity} × ${item.unitPriceRupees} (GST ${item.gstPercent}%)`,
          ).join('; '),
          transaction.taxableAmountRupees,
          transaction.gstAmountRupees,
          transaction.totalAmountRupees,
          `${transaction.paymentMethod.toUpperCase()}${transaction.bankName ? ` (${transaction.bankName})` : ''}`,
          reportExcelDate(transaction.createdAt),
          transaction.status,
          transaction.cancellationReason ?? '',
          transaction.cancelledAt ? reportExcelDate(transaction.cancelledAt) : '',
        ]),
        currencyColumns: [2, 3, 4],
        totalColumn: 4,
        total: sum((transaction) => transaction.totalAmountRupees),
        totals: {
          2: sum((transaction) => transaction.taxableAmountRupees),
          3: sum((transaction) => transaction.gstAmountRupees),
        },
      }, `sales-report-${filters.from}-to-${filters.to}.xlsx`)
    } catch (exportError) {
      setError(exportError instanceof Error
        ? `Unable to export sales report: ${exportError.message}`
        : 'Unable to export sales report.')
    }
  }

  return (
    <>
    <main className="page coupon-report-page sales-report-page">
      <div className="coupon-report-heading">
        <div>
          <span className="settings-eyebrow">REPORTS</span>
          <h1>Sales Report</h1>
          <p>Review sales bills with taxable amount, GST, and payment collections.</p>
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
        </div>

        {error && <p className="coupon-report-error" role="alert">{error}</p>}

        <div className="coupon-report-filter-actions">
          <button className="settings-primary-button" type="submit" disabled={loading}>
            <Search size={15} />
            {loading ? 'Generating…' : 'Search'}
          </button>
          <button className="secondary-button" type="button" onClick={clearReport}>
            <RotateCcw size={14} />
            Clear
          </button>
          {transactions !== null && applied && (
            <>
              <button
                className="secondary-button"
                type="button"
                onClick={printReport}
                disabled={loading}
              >
                <Printer size={15} />
                Print / Save PDF
              </button>
              <button
                className="settings-primary-button"
                type="button"
                onClick={() => void exportExcel()}
                disabled={loading || rows.length === 0}
              >
                <Download size={15} />
                Excel
              </button>
            </>
          )}
        </div>
      </form>

      {transactions !== null && applied && (
        <>
          <section className="coupon-report-data-panel">
            <div className="coupon-report-table-heading">
              <div>
                <h2>Sales Bills</h2>
                <p>
                  {rows.length} bill{rows.length === 1 ? '' : 's'} in the selected range
                </p>
              </div>
              <label className="coupon-report-search">
                <Search size={15} aria-hidden="true" />
                <input
                  type="search"
                  placeholder="Search report records"
                  aria-label="Search report records"
                  value={searchText}
                  onChange={(event) => setSearchText(event.currentTarget.value)}
                />
              </label>
            </div>

            {rows.length === 0 ? (
              <div className="coupon-report-empty" role="status">
                <strong>No records found</strong>
                <span>No sales bills match the selected dates.</span>
              </div>
            ) : (
              <div className="coupon-report-table-wrap">
                <table className="coupon-report-table">
                  <thead>
                    <tr>
                      <th scope="col">Sales Bill No</th>
                      <th scope="col">Item Details</th>
                      <th scope="col">Taxable (Rs.)</th>
                      <th scope="col">GST (Rs.)</th>
                      <th scope="col">Total (Rs.)</th>
                      <th scope="col">Payment</th>
                      <th scope="col">Date</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((transaction) => (
                      <tr
                        key={transaction.id}
                        className={transaction.status === 'CANCELLED' ? 'receipt-row-cancelled' : undefined}
                      >
                        <td className="coupon-report-bill-number">{transaction.receiptNumber}</td>
                        <td>
                          <div className="coupon-report-item-list">
                            {transaction.items.map((item) => (
                              <div className="coupon-report-item" key={item.salesItemId}>
                                <strong dir="auto">{item.itemName}</strong>
                                <small>
                                  {item.quantity} × {formatRupees(item.unitPriceRupees)} · GST{' '}
                                  {item.gstPercent}%
                                </small>
                              </div>
                            ))}
                          </div>
                        </td>
                        <td>{formatRupees(transaction.taxableAmountRupees)}</td>
                        <td>{formatRupees(transaction.gstAmountRupees)}</td>
                        <td className="coupon-report-amount">
                          {formatRupees(transaction.totalAmountRupees)}
                        </td>
                        <td>
                          {transaction.paymentMethod.toUpperCase()}
                          {transaction.bankName ? ` (${transaction.bankName})` : ''}
                          {transaction.status === 'CANCELLED' && (
                            <span className="receipt-status-cancelled"> CANCELLED</span>
                          )}
                        </td>
                        <td>{formatTransactionDate(transaction.createdAt)}</td>
                        <td>
                          <div className="coupon-report-row-actions">
                            <button
                              className="coupon-report-action"
                              type="button"
                              title="View Bill"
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
                              title="Cancel Bill"
                              disabled={transaction.status === 'CANCELLED' || cancellingId === transaction.id}
                              onClick={() => void cancelTransaction(transaction)}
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
            )}
          </section>

          <section className="coupon-report-summary" aria-label="Sales summary">
            <div>
              <span>Taxable Amount</span>
              <strong>{formatRupees(sum((t) => t.taxableAmountRupees))}</strong>
            </div>
            <div>
              <span>GST Amount</span>
              <strong>{formatRupees(sum((t) => t.gstAmountRupees))}</strong>
            </div>
            <div>
              <span>Cash</span>
              <strong>{formatRupees(sum((t) => t.totalAmountRupees, 'cash'))}</strong>
            </div>
            <div>
              <span>UPI</span>
              <strong>{formatRupees(sum((t) => t.totalAmountRupees, 'upi'))}</strong>
            </div>
            <div className="coupon-report-summary-total">
              <span>Total Amount</span>
              <strong>{formatRupees(sum((t) => t.totalAmountRupees))}</strong>
            </div>
          </section>

          <div className="sales-report-print-container" aria-hidden="true">
            <article className="sales-report-print-document">
              <header className="sales-report-print-heading">
                <p className="sales-report-print-temple">ಶ್ರೀ ಮಾರಿಯಮ್ಮ ದೇವಸ್ಥಾನ · Sri Mariyamma Temple</p>
                <h1>Sales Report</h1>
                <p>Receipt Date: {formatReportDate(applied.from)} - {formatReportDate(applied.to)}</p>
                {searchText.trim() && <p>Search: {searchText.trim()}</p>}
                <p>Cancelled bills remain listed; totals exclude cancelled bills.</p>
              </header>

              <section className="sales-report-print-summary" aria-label="Sales totals">
                <div><span>Active Bills</span><strong>{rows.length - cancelledTransactionCount}</strong></div>
                <div><span>Cancelled Bills</span><strong>{cancelledTransactionCount}</strong></div>
                <div><span>Quantity Sold</span><strong>{activeSalesQuantity.toLocaleString('en-IN')}</strong></div>
                <div><span>Taxable Amount</span><strong>{formatRupees(sum((transaction) => transaction.taxableAmountRupees))}</strong></div>
                <div><span>GST Amount</span><strong>{formatRupees(sum((transaction) => transaction.gstAmountRupees))}</strong></div>
                <div><span>Cash</span><strong>{formatRupees(sum((transaction) => transaction.totalAmountRupees, 'cash'))}</strong></div>
                <div><span>UPI</span><strong>{formatRupees(sum((transaction) => transaction.totalAmountRupees, 'upi'))}</strong></div>
                <div><span>Total Amount</span><strong>{formatRupees(sum((transaction) => transaction.totalAmountRupees))}</strong></div>
              </section>

              <table className="sales-report-print-table">
                <thead>
                  <tr>
                    <th>Sales Bill No. / Date</th>
                    <th>Items</th>
                    <th>Taxable (Rs.)</th>
                    <th>GST (Rs.)</th>
                    <th>Total (Rs.)</th>
                    <th>Payment / Bank</th>
                    <th>Status / Cancellation</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr><td colSpan={7} className="sales-report-print-empty">No sales bills found for these filters.</td></tr>
                  ) : rows.map((transaction) => (
                    <tr key={transaction.id} className={transaction.status === 'CANCELLED' ? 'receipt-row-cancelled' : undefined}>
                      <td>{transaction.receiptNumber}<small>{formatTransactionDate(transaction.createdAt)}</small></td>
                      <td>
                        {transaction.items.map((item) => (
                          <div key={item.salesItemId}>
                            <strong dir="auto">{item.itemName}</strong>
                            <small>
                              {item.quantity} × {formatRupees(item.unitPriceRupees)}
                              {' · GST '}{item.gstPercent}%
                              {' · Total '}{formatRupees(item.totalRupees)}
                            </small>
                          </div>
                        ))}
                      </td>
                      <td>{formatRupees(transaction.taxableAmountRupees)}</td>
                      <td>{formatRupees(transaction.gstAmountRupees)}</td>
                      <td>{formatRupees(transaction.totalAmountRupees)}</td>
                      <td>
                        {transaction.paymentMethod.toUpperCase()}
                        {transaction.bankName ? <small>{transaction.bankName}</small> : null}
                      </td>
                      <td>
                        {transaction.status}
                        {transaction.status === 'CANCELLED' && (
                          <>
                            {transaction.cancelledAt && <small>{formatTransactionDate(transaction.cancelledAt)}</small>}
                            {transaction.cancellationReason && <small>{transaction.cancellationReason}</small>}
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={2}>GRAND TOTAL (ACTIVE BILLS)</td>
                    <td>{formatRupees(sum((transaction) => transaction.taxableAmountRupees))}</td>
                    <td>{formatRupees(sum((transaction) => transaction.gstAmountRupees))}</td>
                    <td>{formatRupees(sum((transaction) => transaction.totalAmountRupees))}</td>
                    <td colSpan={2}>Cash {formatRupees(sum((transaction) => transaction.totalAmountRupees, 'cash'))}
                      {' · '}UPI {formatRupees(sum((transaction) => transaction.totalAmountRupees, 'upi'))}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </article>
          </div>
        </>
      )}

      {viewReceipt && (
        <div className="nitya-modal-backdrop nitya-receipt-backdrop" role="presentation">
          <section className="nitya-receipt-modal" role="dialog" aria-modal="true" aria-label="Sales bill">
            <SalesReceipt transaction={viewReceipt} />
            <button className="secondary-button" type="button" onClick={() => setViewReceipt(null)}>Close</button>
          </section>
        </div>
      )}
    </main>
    {printReceipt && (
      <div className="sales-thermal-receipt-print-container" aria-hidden="true">
        <SalesThermalReceipt transaction={printReceipt} />
      </div>
    )}
    </>
  )
}
