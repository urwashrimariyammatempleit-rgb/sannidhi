'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Printer, Search, X } from 'lucide-react'
import Link from 'next/link'
import MiscellaneousReceiptPaper from '@/components/MiscellaneousReceiptPaper'
import { getMiscellaneousReceipts } from '@/services/miscellaneousReceipts'
import type { MiscellaneousReceipt } from '@/types/miscellaneousReceipt'

const amountFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function rupees(amount: number): string {
  return `₹${amountFormatter.format(amount)}`
}

function fullName(receipt: MiscellaneousReceipt): string {
  return `${receipt.sevedar.firstName} ${receipt.sevedar.lastName}`.trim()
}

function paymentLabel(receipt: MiscellaneousReceipt): string {
  const { mode, bankName } = receipt.payment
  const labels = { CASH: 'Cash', UPI: 'UPI', ONLINE: 'Online', CHEQUE: 'Cheque' }
  return `${labels[mode]}${bankName ? ` (${bankName})` : ''}`
}

export default function MiscellaneousReceiptHistory() {
  const [receipts, setReceipts] = useState<MiscellaneousReceipt[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [activeReceipt, setActiveReceipt] = useState<MiscellaneousReceipt | null>(null)

  useEffect(() => {
    let active = true
    getMiscellaneousReceipts()
      .then((loaded) => {
        if (active) setReceipts(loaded)
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error ? loadError.message : 'Unable to load receipt history.',
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const visibleReceipts = useMemo(() => {
    const text = search.normalize('NFC').toLocaleLowerCase().trim()
    if (!text) return receipts
    return receipts.filter((receipt) =>
      [
        receipt.receiptNumber,
        fullName(receipt),
        receipt.sevedar.primaryMobile,
        ...receipt.items.map((item) => item.itemName),
      ]
        .join(' ')
        .normalize('NFC')
        .toLocaleLowerCase()
        .includes(text),
    )
  }, [receipts, search])

  function printReceipt() {
    document.body.classList.add('temple-receipt-printing')
    try {
      window.print()
    } finally {
      document.body.classList.remove('temple-receipt-printing')
    }
  }

  return (
    <>
    <main className="page nitya-seva-booking-page">
      <Link className="back-link" href="/miscellaneous-receipts">
        <ArrowLeft size={16} />
        Back to Miscellaneous Receipts
      </Link>

      <header className="nitya-booking-heading">
        <div>
          <span className="settings-eyebrow">RECEIPTS</span>
          <h1>Miscellaneous Receipts History</h1>
          <p>Previous miscellaneous receipts. View details or reprint a receipt.</p>
        </div>
      </header>

      <section className="nitya-booking-panel">
        <div className="nitya-sevedar-search">
          <label className="nitya-field">
            <span>Search by Receipt No. / Name / Mobile / Item</span>
            <div className="nitya-search-input">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.currentTarget.value)}
                placeholder="Search receipts"
                autoComplete="off"
              />
            </div>
          </label>
        </div>

        {error && <p className="api-error" role="alert">{error}</p>}
        {loading ? (
          <p className="nitya-empty-state" role="status">Loading receipt history…</p>
        ) : visibleReceipts.length === 0 ? (
          <div className="nitya-empty-state">
            <strong>{receipts.length === 0 ? 'No miscellaneous receipts yet' : 'No matching receipts'}</strong>
            <span>
              {receipts.length === 0
                ? 'Saved receipts will appear here.'
                : 'Try a different receipt number, name, mobile number or item.'}
            </span>
          </div>
        ) : (
          <div className="nitya-history-table-wrap">
            <table className="nitya-history-table">
              <thead>
                <tr>
                  <th>Receipt No.</th>
                  <th>Date</th>
                  <th>Sevedar</th>
                  <th>Mobile</th>
                  <th>Item / Income Head</th>
                  <th>Amount</th>
                  <th>Payment</th>
                  <th>Status</th>
                  <th>Receipt</th>
                </tr>
              </thead>
              <tbody>
                {visibleReceipts.map((receipt) => (
                  <tr key={receipt.id}>
                    <td>{receipt.receiptNumber}</td>
                    <td>
                      {new Intl.DateTimeFormat('en-IN', {
                        dateStyle: 'medium',
                        timeZone: 'Asia/Kolkata',
                      }).format(new Date(receipt.createdAt))}
                    </td>
                    <td>{fullName(receipt)}</td>
                    <td>{receipt.sevedar.primaryMobile}</td>
                    <td>{receipt.items.map((item) => item.itemName).join(', ')}</td>
                    <td>{rupees(receipt.totalAmountRupees)}</td>
                    <td>{paymentLabel(receipt)}</td>
                    <td>
                      <span className={`nitya-history-status nitya-payment-${receipt.payment.status.toLowerCase()}`}>
                        {receipt.payment.status}
                      </span>
                    </td>
                    <td>
                      <button className="secondary-button nitya-view-receipt" type="button" onClick={() => setActiveReceipt(receipt)}>
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {activeReceipt && (
        <>
          <div className="nitya-modal-backdrop nitya-receipt-backdrop" role="presentation">
            <section className="nitya-receipt-modal" role="dialog" aria-modal="true" aria-label="Miscellaneous receipt">
              <header className="nitya-receipt-modal-heading">
                <strong>{activeReceipt.receiptNumber}</strong>
                <div>
                  <button className="secondary-button" type="button" onClick={printReceipt}>
                    <Printer size={15} />
                    Print Receipt
                  </button>
                  <button className="table-action-button" type="button" onClick={() => setActiveReceipt(null)} aria-label="Close receipt">
                    <X size={17} />
                  </button>
                </div>
              </header>
              <MiscellaneousReceiptPaper receipt={activeReceipt} />
            </section>
          </div>
        </>
      )}
    </main>
    <div className="nitya-seva-print-container" aria-hidden="true">
      {activeReceipt && <MiscellaneousReceiptPaper receipt={activeReceipt} />}
    </div>
    </>
  )
}
