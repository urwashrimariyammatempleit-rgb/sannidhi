'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { ArrowLeft, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import Link from 'next/link'
import SalesReceipt from '@/components/SalesReceipt'
import UpiBankSelect from '@/components/UpiBankSelect'
import { createSalesTransaction, getSalesItems } from '@/services/sales'
import type { SalesPaymentMethod, SalesTransaction } from '@/types/sales'
import { formatRupees } from '@/utils/currency'

function linePaise(priceRupees: number, gstPercent: number, quantity: number) {
  const taxable = Math.round(priceRupees * 100) * quantity
  const gst = Math.round((taxable * Math.round(gstPercent * 100)) / 10000)
  return { taxable, gst }
}

export default function SalesBilling() {
  const [items, setItems] = useState<Awaited<ReturnType<typeof getSalesItems>>>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [paymentMethod, setPaymentMethod] = useState<SalesPaymentMethod>('cash')
  const [bankId, setBankId] = useState('')
  const [cashReceived, setCashReceived] = useState('')
  const [paymentError, setPaymentError] = useState('')
  const [isPaying, setIsPaying] = useState(false)
  const [receipt, setReceipt] = useState<SalesTransaction | null>(null)
  const paymentInFlight = useRef(false)
  const idempotencyRequest = useRef<{ fingerprint: string; key: string } | null>(null)

  const loadItems = useCallback(async () => {
    try {
      setItems(await getSalesItems(true))
      setLoadError('')
    } catch (requestError) {
      setLoadError(
        requestError instanceof Error ? requestError.message : 'Unable to load sales items.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadItems()
  }, [loadItems])

  const selectedItems = items.filter((item) => quantities[item.id] !== undefined)
  const totals = selectedItems.reduce(
    (sum, item) => {
      const { taxable, gst } = linePaise(item.priceRupees, item.gstPercent, quantities[item.id])
      return { taxable: sum.taxable + taxable, gst: sum.gst + gst }
    },
    { taxable: 0, gst: 0 },
  )
  const grandPaise = totals.taxable + totals.gst
  const totalsAreValid = Number.isSafeInteger(grandPaise)
  const cashPaise = cashReceived.trim() === '' ? null : Math.round(Number(cashReceived) * 100)
  const balancePaise = cashPaise !== null && Number.isFinite(cashPaise) ? cashPaise - grandPaise : null

  function addOne(itemId: string) {
    setPaymentError('')
    setQuantities((current) => {
      const next = (current[itemId] ?? 0) + 1
      return Number.isSafeInteger(next) ? { ...current, [itemId]: next } : current
    })
  }

  function setQuantity(itemId: string, quantity: number) {
    if (!Number.isSafeInteger(quantity) || quantity < 1) return
    setPaymentError('')
    setQuantities((current) => ({ ...current, [itemId]: quantity }))
  }

  function removeItem(itemId: string) {
    setQuantities((current) => {
      const next = { ...current }
      delete next[itemId]
      return next
    })
  }

  function resetBill() {
    setQuantities({})
    setPaymentMethod('cash')
    setBankId('')
    setCashReceived('')
    setPaymentError('')
    idempotencyRequest.current = null
  }

  async function completePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (paymentInFlight.current || receipt) return

    if (selectedItems.length === 0) {
      setPaymentError('Select at least one sales item before completing payment.')
      return
    }
    if (!totalsAreValid) {
      setPaymentError('The bill total is too large to process.')
      return
    }
    if (paymentMethod === 'cash' && balancePaise !== null && balancePaise < 0) {
      setPaymentError('Cash received is less than the total amount.')
      return
    }

    const lines = selectedItems.map((item) => ({
      salesItemId: item.id,
      quantity: quantities[item.id],
    }))
    if (paymentMethod === 'upi' && !bankId) {
      setPaymentError('Select a bank for UPI payment.')
      return
    }
    const fingerprint = JSON.stringify({
      paymentMethod,
      bankId,
      items: [...lines].sort((left, right) => left.salesItemId.localeCompare(right.salesItemId)),
    })
    if (idempotencyRequest.current?.fingerprint !== fingerprint) {
      idempotencyRequest.current = { fingerprint, key: globalThis.crypto.randomUUID() }
    }

    paymentInFlight.current = true
    setIsPaying(true)
    setPaymentError('')
    try {
      const completed = await createSalesTransaction({
        idempotencyKey: idempotencyRequest.current.key,
        paymentMethod,
        ...(paymentMethod === 'upi' ? { bankId } : {}),
        items: lines,
      })
      flushSync(() => setReceipt(completed))
      resetBill()
      printCurrentReceipt()
    } catch (requestError) {
      setPaymentError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to complete payment. Please try again.',
      )
    } finally {
      paymentInFlight.current = false
      setIsPaying(false)
    }
  }

  // Print the saved receipt on the shared temple stationery.
  function printCurrentReceipt() {
    document.body.classList.add('temple-receipt-printing')
    try {
      window.print()
    } catch (printError) {
      setPaymentError(
        `The bill was saved, but the receipt could not be printed: ${
          printError instanceof Error ? printError.message : 'Unknown print error.'
        }`,
      )
    } finally {
      document.body.classList.remove('temple-receipt-printing')
      setReceipt(null)
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    }
  }

  return (
    <>
    <main className="page cb-page sb-page">
      <Link className="back-link" href="/dashboard">
        <ArrowLeft size={16} aria-hidden="true" />
        Back to dashboard
      </Link>
      <div className="cb-heading">
        <h1>Sales</h1>
        <Link className="sb-back-link" href="/coupons">
          <ArrowLeft size={15} />
          Coupon Billing
        </Link>
      </div>

      <div className="cb-layout">
        <section className="cb-coupons" aria-label="Available sales items">
          {loadError && <p className="api-error" role="alert">{loadError}</p>}

          {loading && items.length === 0 ? (
            <p className="coupon-empty-state">Loading sales items…</p>
          ) : items.length === 0 ? (
            <div className="coupon-empty-state">
              <span className="coupon-empty-icon">
                <ShoppingBag size={21} />
              </span>
              <strong>No active sales items</strong>
              <span>Add or activate items in Settings → Seva / Pooja Master → Sales Master.</span>
              <button className="refresh-button" type="button" onClick={() => void loadItems()}>
                Refresh
              </button>
            </div>
          ) : (
            <div className="cb-grid">
              {items.map((item) => {
                const quantity = quantities[item.id]

                return (
                  <button
                    className={`cb-coupon${quantity ? ' cb-coupon-selected' : ''}`}
                    key={item.id}
                    type="button"
                    disabled={isPaying}
                    onClick={() => addOne(item.id)}
                  >
                    {quantity ? <span className="cb-coupon-qty">× {quantity}</span> : null}
                    <strong dir="auto">{item.name}</strong>
                    <span className="cb-coupon-price">{formatRupees(item.priceRupees)}</span>
                    <span className="cb-coupon-key">GST {item.gstPercent}%</span>
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <form className="cb-payment" onSubmit={completePayment}>
          <div className="cb-summary">
            <div className="cb-summary-heading">
              <h2>Amount Summary</h2>
              {selectedItems.length > 0 && (
                <button type="button" className="cb-clear" disabled={isPaying} onClick={resetBill}>
                  Clear
                </button>
              )}
            </div>
            {selectedItems.length === 0 ? (
              <p className="coupon-cart-empty">Click an item to add it to the bill.</p>
            ) : (
              <div className="cb-summary-list">
                {selectedItems.map((item) => {
                  const quantity = quantities[item.id]
                  const { taxable } = linePaise(item.priceRupees, item.gstPercent, quantity)

                  return (
                    <div className="cb-summary-row" key={item.id}>
                      <div className="cb-summary-name">
                        <strong dir="auto">{item.name}</strong>
                        <small>{formatRupees(item.priceRupees)} each</small>
                      </div>
                      <div className="quantity-control">
                        <button
                          type="button"
                          aria-label={`Decrease quantity for ${item.name}`}
                          disabled={isPaying || quantity <= 1}
                          onClick={() => setQuantity(item.id, quantity - 1)}
                        >
                          <Minus size={14} />
                        </button>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          aria-label={`Quantity for ${item.name}`}
                          value={quantity}
                          disabled={isPaying}
                          onChange={(event) => setQuantity(item.id, Number(event.currentTarget.value))}
                        />
                        <button
                          type="button"
                          aria-label={`Increase quantity for ${item.name}`}
                          disabled={isPaying}
                          onClick={() => setQuantity(item.id, quantity + 1)}
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                      <strong className="coupon-cart-line-total">{formatRupees(taxable / 100)}</strong>
                      <button
                        type="button"
                        className="cb-remove"
                        aria-label={`Remove ${item.name}`}
                        disabled={isPaying}
                        onClick={() => removeItem(item.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
            <div className="sb-tax-line">
              <span>Taxable Amount</span>
              <span data-testid="sb-taxable">{formatRupees(totals.taxable / 100)}</span>
            </div>
            <div className="sb-tax-line">
              <span>GST Amount</span>
              <span data-testid="sb-gst">{formatRupees(totals.gst / 100)}</span>
            </div>
            <div className="cb-total">
              <span>Grand Total</span>
              <strong data-testid="sb-grand">
                {totalsAreValid ? formatRupees(grandPaise / 100) : 'Amount too large'}
              </strong>
            </div>
          </div>

          <fieldset className="payment-method-options" disabled={isPaying}>
            <legend>Payment Mode</legend>
            {(['cash', 'upi'] as const).map((method) => (
              <label
                key={method}
                className={`payment-method-option${paymentMethod === method ? ' payment-method-selected' : ''}`}
              >
                <input
                  type="radio"
                  name="payment-method"
                  value={method}
                  checked={paymentMethod === method}
                  onChange={() => {
                    setPaymentMethod(method)
                    if (method !== 'upi') setBankId('')
                    setPaymentError('')
                  }}
                />
                <span>{method === 'cash' ? 'Cash' : 'UPI'}</span>
              </label>
            ))}
          </fieldset>

          {paymentMethod === 'upi' && (
            <UpiBankSelect
              id="sb-bank"
              bankId={bankId}
              onChange={(id) => { setBankId(id); setPaymentError('') }}
              disabled={isPaying}
            />
          )}

          {paymentMethod === 'cash' && (
            <div className="cb-field">
              <label htmlFor="sb-cash">Cash Received (₹)</label>
              <input
                id="sb-cash"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder="0.00"
                value={cashReceived}
                disabled={isPaying}
                onChange={(event) => {
                  setCashReceived(event.target.value)
                  setPaymentError('')
                }}
              />
              {balancePaise !== null && balancePaise >= 0 && grandPaise > 0 && (
                <small className="cb-balance">Return: {formatRupees(balancePaise / 100)}</small>
              )}
            </div>
          )}

          {paymentError && <p className="form-error" role="alert">{paymentError}</p>}
          <button className="cb-submit" type="submit" disabled={isPaying || receipt !== null}>
            {isPaying ? 'Saving…' : 'Save & Print'}
          </button>
        </form>
      </div>

    </main>
    {receipt && (
      <div className="nitya-seva-print-container" aria-hidden="true">
        <SalesReceipt transaction={receipt} />
      </div>
    )}
    </>
  )
}
