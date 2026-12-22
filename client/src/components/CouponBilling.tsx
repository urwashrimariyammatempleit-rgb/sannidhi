'use client'

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { ArrowLeft, ArrowUpRight, Minus, Plus, Radio, ShoppingBag, Ticket, Trash2 } from 'lucide-react'
import Link from 'next/link'
import CouponThermalReceipt from '@/components/CouponThermalReceipt'
import { useCoupons } from '@/hooks/useCoupons'
import { createCouponTransaction } from '@/services/coupons'
import { getBanks } from '@/services/banks'
import type { Bank } from '@/types/bank'
import type { PaymentMethod, CouponTransaction } from '@/types/couponTransaction'
import { formatRupees } from '@/utils/currency'
import { printThermalReceipt } from '@/utils/thermalPrint'

export default function CouponBilling() {
  const { coupons, loading, error, liveUpdatesConnected, refresh } = useCoupons(true)
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [quantityInputs, setQuantityInputs] = useState<Record<string, string>>({})
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash')
  const [paymentError, setPaymentError] = useState('')
  const [isPaying, setIsPaying] = useState(false)
  const [receipt, setReceipt] = useState<CouponTransaction | null>(null)
  const [banks, setBanks] = useState<Bank[]>([])
  const [banksLoading, setBanksLoading] = useState(false)
  const [banksError, setBanksError] = useState('')
  const [bankId, setBankId] = useState('')
  const bankSelect = useRef<HTMLSelectElement>(null)
  const paymentInFlight = useRef(false)
  const idempotencyRequest = useRef<{ fingerprint: string; key: string } | null>(null)
  const submitButton = useRef<HTMLButtonElement>(null)
  const paymentForm = useRef<HTMLFormElement>(null)

  const selectedCoupons = coupons.filter((coupon) => quantities[coupon.id] !== undefined)
  const orderTotalPaise = selectedCoupons.reduce((total, coupon) => {
    const unitPricePaise = Math.round(coupon.rateRupees * 100)
    return total + unitPricePaise * quantities[coupon.id]
  }, 0)
  const orderTotalIsValid = Number.isSafeInteger(orderTotalPaise)
  const totalQuantity = selectedCoupons.reduce((total, coupon) => total + quantities[coupon.id], 0)

  const keyboardBlocked = isPaying || receipt !== null

  function clearQuantityInput(couponId: string) {
    setQuantityInputs((current) => {
      if (current[couponId] === undefined) return current
      const next = { ...current }
      delete next[couponId]
      return next
    })
  }

  function addOne(couponId: string) {
    setPaymentError('')
    setQuantities((current) => {
      const next = (current[couponId] ?? 0) + 1
      return Number.isSafeInteger(next) ? { ...current, [couponId]: next } : current
    })
    clearQuantityInput(couponId)
  }

  function updateQuantity(couponId: string, quantity: number) {
    if (!Number.isSafeInteger(quantity) || quantity < 1) return
    setPaymentError('')
    setQuantities((current) => ({ ...current, [couponId]: quantity }))
    clearQuantityInput(couponId)
  }

  function removeCoupon(couponId: string) {
    setQuantities((current) => {
      const next = { ...current }
      delete next[couponId]
      return next
    })
    clearQuantityInput(couponId)
  }

  function editQuantity(couponId: string, value: string) {
    setQuantityInputs((current) => ({ ...current, [couponId]: value }))
    const quantity = Number(value)
    if (value !== '' && Number.isSafeInteger(quantity) && quantity > 0) {
      setPaymentError('')
      setQuantities((current) => ({ ...current, [couponId]: quantity }))
    }
  }

  useEffect(() => {
    if (paymentMethod !== 'upi') return
    let cancelled = false
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBanksLoading(true)
    getBanks(true)
      .then((activeBanks) => {
        if (cancelled) return
        setBanks(activeBanks)
        setBanksError('')
        setBankId((current) => {
          if (activeBanks.some((bank) => bank.id === current)) return current
          return activeBanks.find((bank) => bank.isDefaultCouponBank)?.id ?? ''
        })
      })
      .catch((requestError: unknown) => {
        if (cancelled) return
        setBanks([])
        setBanksError(
          requestError instanceof Error ? requestError.message : 'Unable to load bank accounts.',
        )
      })
      .finally(() => {
        if (!cancelled) setBanksLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [paymentMethod])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return

      if (/^F([1-9]|1[0-2])$/.test(event.key)) {
        const coupon = coupons.find((item) => item.functionKey === event.key)
        if (!coupon) return
        event.preventDefault()
        if (event.repeat || keyboardBlocked) return
        addOne(coupon.id)
        return
      }

      // Enter with nothing focused jumps from coupon selection to the payment mode.
      if (event.key === 'Enter' && !keyboardBlocked) {
        const active = document.activeElement
        if (active && active !== document.body) return
        event.preventDefault()
        if (event.repeat) return
        paymentForm.current
          ?.querySelector<HTMLInputElement>('input[name="payment-method"]:checked')
          ?.focus()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupons, keyboardBlocked])

  function handleFormKeyDown(event: ReactKeyboardEvent<HTMLFormElement>) {
    if (event.key !== 'Enter') return
    const target = event.target as HTMLElement
    if (target === submitButton.current) {
      if (event.repeat) event.preventDefault()
      return
    }

    event.preventDefault()
    if (event.repeat) return

    if (target === bankSelect.current) {
      submitButton.current?.focus()
    } else if (paymentMethod === 'upi' && bankSelect.current) {
      bankSelect.current.focus()
    } else {
      submitButton.current?.focus()
    }
  }

  function resetBill() {
    setQuantities({})
    setQuantityInputs({})
    setPaymentMethod('cash')
    setBankId('')
    setPaymentError('')
    idempotencyRequest.current = null
  }

  async function completePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (paymentInFlight.current || receipt) return

    if (selectedCoupons.length === 0) {
      setPaymentError('Select at least one coupon before completing payment.')
      return
    }
    if (!orderTotalIsValid) {
      setPaymentError('The payment total is too large to process.')
      return
    }
    if (paymentMethod === 'upi' && !bankId) {
      setPaymentError(
        banks.length === 0
          ? 'No active bank accounts available. Please add a bank in Temple Master.'
          : 'Select a bank for UPI payment.',
      )
      bankSelect.current?.focus()
      return
    }

    const items = selectedCoupons.map((coupon) => ({
      couponId: coupon.id,
      quantity: quantities[coupon.id],
    }))
    const selectedBankId = paymentMethod === 'upi' ? bankId : null
    const fingerprint = JSON.stringify({
      paymentMethod,
      ...(selectedBankId ? { bankId: selectedBankId } : {}),
      items: [...items].sort((left, right) => left.couponId.localeCompare(right.couponId)),
    })
    if (idempotencyRequest.current?.fingerprint !== fingerprint) {
      idempotencyRequest.current = {
        fingerprint,
        key: globalThis.crypto.randomUUID(),
      }
    }

    paymentInFlight.current = true
    setIsPaying(true)
    setPaymentError('')
    try {
      const completed = await createCouponTransaction({
        idempotencyKey: idempotencyRequest.current.key,
        paymentMethod,
        bankId: selectedBankId,
        items,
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

  // The dedicated thermal-print document opens only the receipt in print preview.
  function printCurrentReceipt() {
    const receiptElement = document.querySelector<HTMLElement>(
      '.coupon-receipt-print-container .coupon-receipt-print',
    )
    if (!printThermalReceipt(receiptElement)) {
      setPaymentError('Payment was saved, but the print preview could not be opened.')
    }
    setReceipt(null)
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }

  return (
    <main className="page cb-page">
      <Link className="back-link" href="/dashboard">
        <ArrowLeft size={16} aria-hidden="true" />
        Back to dashboard
      </Link>
      <div className="cb-heading">
        <h1>Coupons</h1>
        <div className="cb-heading-actions">
          <Link className="cb-sales-button" href="/coupons/sales">
            <ShoppingBag size={16} />
            SALES
          </Link>
          <span className={`live-status${liveUpdatesConnected ? ' live-status-connected' : ''}`}>
            <Radio size={14} />
            {liveUpdatesConnected ? 'Live updates on' : 'Connecting'}
          </span>
        </div>
      </div>

      <div className="cb-layout">
        <section className="cb-coupons" aria-label="Available coupons">
          {error && <p className="api-error" role="alert">{error}</p>}

          {loading && coupons.length === 0 ? (
            <p className="coupon-empty-state">Loading active coupons…</p>
          ) : coupons.length === 0 ? (
            <div className="coupon-empty-state">
              <span className="coupon-empty-icon">
                <Ticket size={21} />
              </span>
              <strong>No active coupons</strong>
              <span>Activate a configured coupon in Coupons Master to make it available here.</span>
              <Link className="settings-inline-link" href="/settings">
                Open Settings <ArrowUpRight size={14} />
              </Link>
              <button className="refresh-button" type="button" onClick={() => void refresh()}>
                Refresh
              </button>
            </div>
          ) : (
            <div className="cb-grid">
              {coupons.map((coupon) => {
                const quantity = quantities[coupon.id]

                return (
                  <button
                    className={`cb-coupon${quantity ? ' cb-coupon-selected' : ''}`}
                    key={coupon.id}
                    type="button"
                    tabIndex={-1}
                    disabled={isPaying}
                    onClick={() => addOne(coupon.id)}
                  >
                    {quantity ? <span className="cb-coupon-qty">× {quantity}</span> : null}
                    <strong dir="auto">{coupon.nameKn}</strong>
                    <span className="cb-coupon-price">{formatRupees(coupon.rateRupees)}</span>
                    {coupon.functionKey && (
                      <span className="cb-coupon-key">({coupon.functionKey})</span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <form
          className="cb-payment"
          onSubmit={completePayment}
          onKeyDown={handleFormKeyDown}
          ref={paymentForm}
        >
          <div className="cb-summary">
            <div className="cb-summary-heading">
              <h2>Amount Summary</h2>
              {selectedCoupons.length > 0 && (
                <button
                  type="button"
                  className="cb-clear"
                  tabIndex={-1}
                  disabled={isPaying}
                  onClick={resetBill}
                >
                  Clear
                </button>
              )}
            </div>
            {selectedCoupons.length === 0 ? (
              <p className="coupon-cart-empty">Click a coupon or press its function key.</p>
            ) : (
              <div className="cb-summary-list">
                {selectedCoupons.map((coupon) => {
                  const quantity = quantities[coupon.id]
                  const lineTotalPaise = Math.round(coupon.rateRupees * 100) * quantity

                  return (
                    <div className="cb-summary-row" key={coupon.id}>
                      <div className="cb-summary-name">
                        <strong dir="auto">{coupon.nameKn}</strong>
                        <small>{formatRupees(coupon.rateRupees)} each</small>
                      </div>
                      <div className="quantity-control">
                        <button
                          type="button"
                          tabIndex={-1}
                          aria-label={`Decrease quantity for ${coupon.nameKn}`}
                          disabled={isPaying || quantity <= 1}
                          onClick={() => updateQuantity(coupon.id, quantity - 1)}
                        >
                          <Minus size={14} />
                        </button>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          tabIndex={-1}
                          aria-label={`Quantity for ${coupon.nameKn}`}
                          value={quantityInputs[coupon.id] ?? String(quantity)}
                          disabled={isPaying}
                          onChange={(event) => editQuantity(coupon.id, event.currentTarget.value)}
                          onBlur={() => clearQuantityInput(coupon.id)}
                        />
                        <button
                          type="button"
                          tabIndex={-1}
                          aria-label={`Increase quantity for ${coupon.nameKn}`}
                          disabled={isPaying || quantity === Number.MAX_SAFE_INTEGER}
                          onClick={() => updateQuantity(coupon.id, quantity + 1)}
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                      <strong className="coupon-cart-line-total">
                        {Number.isSafeInteger(lineTotalPaise)
                          ? formatRupees(lineTotalPaise / 100)
                          : 'Amount too large'}
                      </strong>
                      <button
                        type="button"
                        className="cb-remove"
                        tabIndex={-1}
                        aria-label={`Remove ${coupon.nameKn}`}
                        disabled={isPaying}
                        onClick={() => removeCoupon(coupon.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
            <div className="cb-total">
              <span>Total Amount ({totalQuantity} coupons)</span>
              <strong>
                {orderTotalIsValid ? formatRupees(orderTotalPaise / 100) : 'Amount too large'}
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
                    setPaymentError('')
                  }}
                />
                <span>{method === 'cash' ? 'Cash' : 'UPI'}</span>
              </label>
            ))}
          </fieldset>

          {paymentMethod === 'upi' && (
            <div className="cb-field">
              <label htmlFor="cb-bank">Select Bank</label>
              {banksLoading && banks.length === 0 ? (
                <small>Loading bank accounts…</small>
              ) : banksError ? (
                <p className="form-error" role="alert">{banksError}</p>
              ) : banks.length === 0 ? (
                <p className="form-error" role="alert">
                  No active bank accounts available. Please add a bank in Temple Master.
                </p>
              ) : (
                <select
                  id="cb-bank"
                  ref={bankSelect}
                  className="cb-bank-select"
                  value={bankId}
                  disabled={isPaying}
                  required
                  onChange={(event) => {
                    setBankId(event.target.value)
                    setPaymentError('')
                  }}
                >
                  <option value="">Select bank</option>
                  {banks.map((bank) => (
                    <option key={bank.id} value={bank.id}>
                      {bank.bankName} – {bank.branch}
                    </option>
                  ))}
                </select>
              )}
              {banks.find((bank) => bank.id === bankId) && (
                <small className="upi-bank-details">
                  A/c {banks.find((bank) => bank.id === bankId)?.accountNumber} · IFSC{' '}
                  {banks.find((bank) => bank.id === bankId)?.ifscCode}
                </small>
              )}
            </div>
          )}

          <div className="cb-field">
            <label htmlFor="cb-received">
              {paymentMethod === 'upi' ? 'UPI Amount Received (Rs.)' : 'Cash Received (Rs.)'}
            </label>
            <input
              id="cb-received"
              type="text"
              readOnly
              tabIndex={-1}
              value={orderTotalIsValid ? (orderTotalPaise / 100).toFixed(2) : ''}
            />
            <small className="cb-balance">Balance Amount: {formatRupees(0)}</small>
          </div>

          {paymentError && <p className="form-error" role="alert">{paymentError}</p>}
          <button
            className="cb-submit"
            type="submit"
            ref={submitButton}
            disabled={isPaying || receipt !== null}
          >
            {isPaying ? 'Saving…' : 'Save & Print'}
          </button>
          <p className="cb-hint">F-keys add coupons · Enter moves to the next field · Enter on Save & Print saves</p>
        </form>
      </div>

      {receipt && (
        <div className="coupon-receipt-print-container" aria-hidden="true">
          <CouponThermalReceipt transaction={receipt} />
        </div>
      )}
    </main>
  )
}
