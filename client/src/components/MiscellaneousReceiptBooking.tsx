'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { ArrowLeft, Check, Clock3, Plus, Printer, Search, Trash2, UserRoundPlus, X } from 'lucide-react'
import Link from 'next/link'
import MiscellaneousReceiptPaper from '@/components/MiscellaneousReceiptPaper'
import UpiBankSelect from '@/components/UpiBankSelect'
import { createSevedar, searchSevedars } from '@/services/nityaSevaBooking'
import { createMiscellaneousReceipt } from '@/services/miscellaneousReceipts'
import { getBanks } from '@/services/banks'
import { miscellaneousReceiptItemsApi } from '@/services/namedMasters'
import type { NamedMasterEntry } from '@/types/namedMaster'
import type { NewSevedar, Sevedar } from '@/types/nityaSevaBooking'
import type { Bank } from '@/types/bank'
import type {
  MiscellaneousReceipt,
  MiscellaneousReceiptPaymentMode,
} from '@/types/miscellaneousReceipt'

type ReceiptLine = { id: string; itemId: string; amount: string }

const paymentModes: Array<{ value: MiscellaneousReceiptPaymentMode; label: string }> = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'ONLINE', label: 'Online' },
  { value: 'CHEQUE', label: 'Cheque' },
]

const emptyNewSevedar: NewSevedar = { firstName: '', lastName: '', primaryMobile: '', address: '' }

const amountFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function newLine(): ReceiptLine {
  return { id: crypto.randomUUID(), itemId: '', amount: '' }
}

function fullName(sevedar: Pick<Sevedar, 'firstName' | 'lastName'>): string {
  return `${sevedar.firstName} ${sevedar.lastName}`.trim()
}

function rupees(amount: number): string {
  return `₹${amountFormatter.format(amount)}`
}

function lineAmount(line: ReceiptLine): number {
  const amount = Number(line.amount)
  return line.amount !== '' && Number.isFinite(amount) && amount > 0 ? amount : 0
}

export default function MiscellaneousReceiptBooking() {
  const [step, setStep] = useState(1)
  const [items, setItems] = useState<NamedMasterEntry[]>([])
  const [loadingItems, setLoadingItems] = useState(true)
  const [itemsError, setItemsError] = useState('')
  const [sevedarSearch, setSevedarSearch] = useState('')
  const [searchResults, setSearchResults] = useState<Sevedar[]>([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [selectedSevedar, setSelectedSevedar] = useState<Sevedar | null>(null)
  const [isNewSevedarOpen, setIsNewSevedarOpen] = useState(false)
  const [newSevedarForm, setNewSevedarForm] = useState<NewSevedar>(emptyNewSevedar)
  const [savingSevedar, setSavingSevedar] = useState(false)
  const [newSevedarError, setNewSevedarError] = useState('')
  const [lines, setLines] = useState<ReceiptLine[]>([newLine()])
  const [remarks, setRemarks] = useState('')
  const [paymentMode, setPaymentMode] = useState<MiscellaneousReceiptPaymentMode>('CASH')
  const [bankId, setBankId] = useState('')
  const [banks, setBanks] = useState<Bank[]>([])
  const [banksLoaded, setBanksLoaded] = useState(false)
  const [bankError, setBankError] = useState('')
  const [transactionReference, setTransactionReference] = useState('')
  const [chequeNumber, setChequeNumber] = useState('')
  const [chequeDate, setChequeDate] = useState('')
  const [amountReceived, setAmountReceived] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [activeReceipt, setActiveReceipt] = useState<MiscellaneousReceipt | null>(null)
  const [successMessage, setSuccessMessage] = useState('')
  const searchRequest = useRef(0)
  const submissionInFlight = useRef(false)
  const idempotencyRequest = useRef<{ fingerprint: string; key: string } | null>(null)

  useEffect(() => {
    let active = true
    miscellaneousReceiptItemsApi
      .list()
      .then((loaded) => {
        if (active) setItems(loaded)
      })
      .catch((loadError: unknown) => {
        if (active) {
          setItemsError(
            loadError instanceof Error ? loadError.message : 'Unable to load receipt items.',
          )
        }
      })
      .finally(() => {
        if (active) setLoadingItems(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if ((paymentMode !== 'ONLINE' && paymentMode !== 'CHEQUE') || banksLoaded) return
    let active = true
    getBanks(true)
      .then((loadedBanks) => {
        if (!active) return
        setBanks(loadedBanks)
        setBanksLoaded(true)
        if (loadedBanks.length === 0) setBankError('No active bank accounts are available.')
      })
      .catch((loadError: unknown) => {
        if (active) {
          setBankError(loadError instanceof Error ? loadError.message : 'Unable to load bank accounts.')
        }
      })
    return () => {
      active = false
    }
  }, [banksLoaded, paymentMode])

  useEffect(() => {
    const search = sevedarSearch.trim()
    const requestId = ++searchRequest.current
    if (selectedSevedar || search.length < 2) return

    const timeout = window.setTimeout(() => {
      setSearchLoading(true)
      setSearchError('')
      searchSevedars(search)
        .then((results) => {
          if (requestId !== searchRequest.current) return
          const exactMobileMatches = /^\d{10}$/.test(search)
            ? results.filter((sevedar) => sevedar.primaryMobile === search)
            : []
          if (exactMobileMatches.length === 1) {
            const exactMobile = exactMobileMatches[0]
            chooseSevedar(exactMobile)
            return
          }
          setSearchResults(results)
        })
        .catch((searchFailure: unknown) => {
          if (requestId === searchRequest.current) {
            setSearchError(
              searchFailure instanceof Error
                ? searchFailure.message
                : 'Unable to search Sevedar records.',
            )
          }
        })
        .finally(() => {
          if (requestId === searchRequest.current) setSearchLoading(false)
        })
    }, 250)

    return () => window.clearTimeout(timeout)
  }, [sevedarSearch, selectedSevedar])

  const totalAmount = useMemo(
    () => lines.reduce((total, line) => total + lineAmount(line), 0),
    [lines],
  )
  const receivedAmount = amountReceived === '' ? 0 : Number(amountReceived)
  const balanceAmount = Math.max(0, totalAmount - receivedAmount)
  const loadingBanks =
    (paymentMode === 'ONLINE' || paymentMode === 'CHEQUE') &&
    !banksLoaded &&
    !bankError

  function chooseSevedar(sevedar: Sevedar) {
    setSelectedSevedar(sevedar)
    setSevedarSearch(fullName(sevedar))
    setSearchResults([])
    setSearchLoading(false)
    setSearchError('')
    setError('')
  }

  function clearSevedarSelection() {
    setSelectedSevedar(null)
    setSevedarSearch('')
    setSearchResults([])
    setSearchLoading(false)
  }

  function startNewReceipt() {
    setStep(1)
    clearSevedarSelection()
    setSearchError('')
    setLines([newLine()])
    setRemarks('')
    setPaymentMode('CASH')
    setBankId('')
    setTransactionReference('')
    setChequeNumber('')
    setChequeDate('')
    setAmountReceived('')
    setError('')
    setSuccessMessage('')
    setActiveReceipt(null)
    idempotencyRequest.current = null
  }

  function updateLine(id: string, changes: Partial<ReceiptLine>) {
    setLines((current) => current.map((line) => (line.id === id ? { ...line, ...changes } : line)))
    setError('')
  }

  async function submitNewSevedar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (savingSevedar) return
    setSavingSevedar(true)
    setNewSevedarError('')
    try {
      const sevedar = await createSevedar({
        firstName: newSevedarForm.firstName.trim(),
        lastName: newSevedarForm.lastName.trim(),
        primaryMobile: newSevedarForm.primaryMobile.trim(),
        address: newSevedarForm.address.trim(),
      })
      chooseSevedar(sevedar)
      setNewSevedarForm(emptyNewSevedar)
      setIsNewSevedarOpen(false)
      setSuccessMessage('Sevedar saved and selected for this receipt.')
    } catch (saveError) {
      setNewSevedarError(
        saveError instanceof Error ? saveError.message : 'Unable to save the Sevedar record.',
      )
    } finally {
      setSavingSevedar(false)
    }
  }

  function nextFromSevedar() {
    if (!selectedSevedar) {
      setError('Search for and select a Sevedar, or register a new one.')
      return
    }
    setError('')
    setSuccessMessage('')
    setStep(2)
  }

  function nextFromReceipt() {
    if (items.length === 0) {
      setError('No receipt items are configured. Add one in Settings → Seva / Pooja Master.')
      return
    }
    for (const [index, line] of lines.entries()) {
      if (!items.some((item) => item.id === line.itemId)) {
        setError(`Select a receipt item for entry ${index + 1}.`)
        return
      }
      if (lineAmount(line) <= 0) {
        setError(`Enter an amount greater than zero for entry ${index + 1}.`)
        return
      }
    }
    if (!Number.isSafeInteger(Math.round(totalAmount * 100))) {
      setError('The receipt total is too large to process.')
      return
    }
    setAmountReceived(totalAmount.toFixed(2))
    setError('')
    setStep(3)
  }

  async function submitReceipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedSevedar || saving || submissionInFlight.current) return
    if (amountReceived === '' || !Number.isFinite(receivedAmount) || receivedAmount < 0) {
      setError('Enter a valid amount received.')
      return
    }
    if (receivedAmount > totalAmount) {
      setError('Amount received cannot exceed the total payment.')
      return
    }
    if (paymentMode !== 'CASH' && !bankId) {
      setError(`Select a bank for ${paymentModes.find((mode) => mode.value === paymentMode)?.label} payment.`)
      return
    }
    if (paymentMode === 'CHEQUE' && (!chequeNumber.trim() || !chequeDate)) {
      setError('Enter the cheque number and cheque date.')
      return
    }

    const receiptInput = {
      sevedarId: selectedSevedar.id,
      remarks: remarks.trim(),
      paymentMode,
      ...(paymentMode !== 'CASH' ? { bankId } : {}),
      ...(paymentMode === 'ONLINE' && transactionReference.trim()
        ? { transactionReference: transactionReference.trim() }
        : {}),
      ...(paymentMode === 'CHEQUE'
        ? { chequeNumber: chequeNumber.trim(), chequeDate }
        : {}),
      amountReceivedRupees: receivedAmount,
      items: lines.map((line) => ({ itemId: line.itemId, amountRupees: lineAmount(line) })),
    }
    const fingerprint = JSON.stringify(receiptInput)
    if (idempotencyRequest.current?.fingerprint !== fingerprint) {
      idempotencyRequest.current = { fingerprint, key: crypto.randomUUID() }
    }

    submissionInFlight.current = true
    setSaving(true)
    setError('')
    let printScheduled = false
    try {
      const result = await createMiscellaneousReceipt({
        ...receiptInput,
        idempotencyKey: idempotencyRequest.current.key,
      })
      flushSync(() => setActiveReceipt(result.receipt))
      window.setTimeout(() => {
        document.body.classList.add('temple-receipt-printing')
        try {
          window.print()
        } finally {
          document.body.classList.remove('temple-receipt-printing')
          flushSync(() => {
            startNewReceipt()
            setSuccessMessage('')
            setSaving(false)
          })
          submissionInFlight.current = false
        }
      }, 100)
      printScheduled = true
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save the receipt.')
    } finally {
      if (!printScheduled) {
        submissionInFlight.current = false
        setSaving(false)
      }
    }
  }

  return (
    <>
    <main className="page nitya-seva-booking-page">
      <Link className="back-link" href="/dashboard">
        <ArrowLeft size={16} />
        Back to dashboard
      </Link>

      <header className="nitya-booking-heading">
        <div>
          <span className="settings-eyebrow">RECEIPTS</span>
          <h1>Miscellaneous Receipts</h1>
          <p>Create a receipt using the saved Sevedar and Miscellaneous Receipt master records.</p>
        </div>
        <div className="nitya-heading-actions">
          <Link className="secondary-button nitya-history-trigger" href="/miscellaneous-receipts/history">
            <Clock3 size={15} />
            History
          </Link>
        </div>
      </header>

      <nav className="nitya-booking-steps" aria-label="Receipt steps">
        {[
          { number: 1, title: 'Sevedar Details' },
          { number: 2, title: 'Receipt Details' },
          { number: 3, title: 'Payment Details' },
        ].map((item) => (
          <button
            className={`nitya-booking-step${step === item.number ? ' nitya-booking-step-active' : ''}${step > item.number ? ' nitya-booking-step-complete' : ''}`}
            key={item.number}
            type="button"
            onClick={() => {
              if (item.number < step) {
                setError('')
                setStep(item.number)
              }
            }}
            disabled={item.number >= step}
            aria-current={step === item.number ? 'step' : undefined}
          >
            <span className="nitya-step-number">
              {step > item.number ? <Check size={14} /> : item.number}
            </span>
            <span>{item.title}</span>
          </button>
        ))}
      </nav>

      {itemsError && <p className="api-error" role="alert">{itemsError}</p>}
      {successMessage && <p className="form-success" role="status">{successMessage}</p>}
      {error && <p className="api-error nitya-booking-error" role="alert">{error}</p>}

      <section className="nitya-booking-panel">
        {step === 1 && (
          <>
            <div className="nitya-panel-heading">
              <div>
                <h2>Sevedar Details</h2>
                <p>Find an existing Sevedar or register a new one.</p>
              </div>
              <button
                className="settings-primary-button"
                type="button"
                onClick={() => {
                  setNewSevedarError('')
                  setIsNewSevedarOpen(true)
                }}
              >
                <UserRoundPlus size={16} />
                New Sevedar
              </button>
            </div>

            <div className="nitya-sevedar-search">
              <label className="nitya-field">
                <span>Search by Mobile / Name</span>
                <div className="nitya-search-input">
                  <Search size={16} aria-hidden="true" />
                  <input
                    type="search"
                    value={sevedarSearch}
                    onChange={(event) => {
                      setSelectedSevedar(null)
                      setSevedarSearch(event.currentTarget.value)
                      setSearchResults([])
                      setSearchLoading(false)
                      setSearchError('')
                      setError('')
                    }}
                    placeholder="Enter mobile number or name"
                    autoComplete="off"
                  />
                  {selectedSevedar && (
                    <button type="button" onClick={clearSevedarSelection} aria-label="Clear selected Sevedar">
                      <X size={15} />
                    </button>
                  )}
                </div>
              </label>
              {searchLoading && <span className="nitya-inline-note">Searching…</span>}
              {searchError && <span className="nitya-inline-error" role="alert">{searchError}</span>}
              {!selectedSevedar &&
                /^\d{10}$/.test(sevedarSearch.trim()) &&
                searchResults.length > 1 && (
                  <p className="nitya-duplicate-mobile-note" role="status">
                    Multiple Sevedars use this number. Select the correct person.
                  </p>
                )}
              {!selectedSevedar && searchResults.length > 0 && (
                <div className="nitya-search-results" role="listbox" aria-label="Matching Sevedars">
                  {searchResults.map((sevedar) => (
                    <button
                      type="button"
                      key={sevedar.id}
                      role="option"
                      aria-selected={false}
                      onClick={() => chooseSevedar(sevedar)}
                    >
                      <span>
                        <strong>{fullName(sevedar)}</strong>
                        <small>{sevedar.primaryMobile} · {sevedar.address || 'No address saved'}</small>
                      </span>
                      <span className="nitya-select-label">Select</span>
                    </button>
                  ))}
                </div>
              )}
              {!selectedSevedar && sevedarSearch.trim().length >= 2 && !searchLoading &&
                searchResults.length === 0 && !searchError && (
                  <p className="nitya-inline-note">No matching Sevedar found. Register a new Sevedar if needed.</p>
                )}
            </div>

            <div className="nitya-form-grid">
              <label className="nitya-field">
                <span>First Name</span>
                <input
                  className={selectedSevedar ? 'booking-selected-contact-value' : undefined}
                  value={selectedSevedar?.firstName ?? ''}
                  readOnly
                  placeholder="Select a Sevedar"
                />
              </label>
              <label className="nitya-field">
                <span>Last Name</span>
                <input
                  className={selectedSevedar ? 'booking-selected-contact-value' : undefined}
                  value={selectedSevedar?.lastName ?? ''}
                  readOnly
                  placeholder="—"
                />
              </label>
              <label className="nitya-field">
                <span>Primary Mobile</span>
                <input
                  className={selectedSevedar ? 'booking-selected-contact-value' : undefined}
                  value={selectedSevedar?.primaryMobile ?? ''}
                  readOnly
                  placeholder="—"
                />
              </label>
              <label className="nitya-field">
                <span>Address</span>
                <input
                  className={selectedSevedar ? 'booking-selected-contact-value' : undefined}
                  value={selectedSevedar?.address ?? ''}
                  readOnly
                  placeholder="—"
                />
              </label>
            </div>

            <div className="nitya-booking-footer">
              <span className="nitya-inline-note">
                {selectedSevedar ? `Selected: ${fullName(selectedSevedar)}` : 'Select a saved Sevedar to continue.'}
              </span>
              <button className="settings-primary-button" type="button" onClick={nextFromSevedar}>
                Next
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="nitya-panel-heading">
              <div>
                <h2>Receipt Details</h2>
                <p>Choose the receipt item (Income Head) from the saved master records.</p>
              </div>
            </div>

            <label className="nitya-field nitya-step-sevedar">
              <span>Select Sevedar</span>
              <select value={selectedSevedar?.id ?? ''} disabled>
                {selectedSevedar && <option value={selectedSevedar.id}>{fullName(selectedSevedar)}</option>}
              </select>
            </label>

            {loadingItems ? (
              <p className="nitya-empty-state" role="status">Loading receipt items…</p>
            ) : items.length === 0 ? (
              <div className="nitya-empty-state">
                <strong>No receipt items are configured.</strong>
                <span>Add an item in Settings → Seva / Pooja Master → Miscellaneous Receipt Master.</span>
              </div>
            ) : (
              <div className="nitya-booking-lines">
                {lines.map((line, index) => (
                  <article className="nitya-booking-line" key={line.id}>
                    <div className="nitya-booking-line-heading">
                      <strong>Receipt Entry {index + 1}</strong>
                      {lines.length > 1 && (
                        <button
                          className="table-action-button delete-group-action"
                          type="button"
                          onClick={() => setLines((current) => current.filter((entry) => entry.id !== line.id))}
                          aria-label={`Remove receipt entry ${index + 1}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                    <div className="nitya-line-grid">
                      <label className="nitya-field">
                        <span>Receipt Item / Income Head <b>*</b></span>
                        <select
                          value={line.itemId}
                          onChange={(event) => updateLine(line.id, { itemId: event.currentTarget.value })}
                        >
                          <option value="">Choose item</option>
                          {items.map((item) => (
                            <option key={item.id} value={item.id}>{item.name}</option>
                          ))}
                        </select>
                      </label>
                      <label className="nitya-field">
                        <span>Amount (Rs.) <b>*</b></span>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={line.amount}
                          onChange={(event) => updateLine(line.id, { amount: event.currentTarget.value })}
                        />
                      </label>
                      <div className="nitya-line-total">
                        <span>Entry Total</span>
                        <strong>{rupees(lineAmount(line))}</strong>
                      </div>
                    </div>
                  </article>
                ))}
                <button className="nitya-add-entry" type="button" onClick={() => setLines((current) => [...current, newLine()])}>
                  <Plus size={16} />
                  Add receipt entry
                </button>
              </div>
            )}

            <div className="nitya-additional-details">
              <label className="nitya-field">
                <span>Remarks</span>
                <textarea value={remarks} onChange={(event) => setRemarks(event.currentTarget.value)} maxLength={1000} rows={3} />
              </label>
            </div>

            <div className="nitya-booking-total">
              <span>Combined Total</span>
              <strong>{rupees(totalAmount)}</strong>
            </div>
            <div className="nitya-booking-footer">
              <button className="secondary-button" type="button" onClick={() => { setError(''); setStep(1) }}>
                Previous
              </button>
              <button
                className="settings-primary-button"
                type="button"
                onClick={nextFromReceipt}
                disabled={loadingItems || items.length === 0}
              >
                Next
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <form onSubmit={submitReceipt}>
            <div className="nitya-panel-heading">
              <div>
                <h2>Payment Details</h2>
                <p>Review the amount and record the payment received.</p>
              </div>
            </div>
            <div className="nitya-payment-summary">
              <div><span>Sevedar</span><strong>{selectedSevedar ? fullName(selectedSevedar) : '—'}</strong></div>
              <div><span>Receipt entries</span><strong>{lines.length}</strong></div>
              <div><span>Total Payment</span><strong>{rupees(totalAmount)}</strong></div>
            </div>
            <div className="nitya-payment-grid">
              <label className="nitya-field">
                <span>Select Payment Mode <b>*</b></span>
                <select
                  value={paymentMode}
                  onChange={(event) => {
                    const mode = event.currentTarget.value as MiscellaneousReceiptPaymentMode
                    setPaymentMode(mode)
                    setBankId('')
                    setTransactionReference('')
                    setChequeNumber('')
                    setChequeDate('')
                    setBankError('')
                    setError('')
                  }}
                >
                  {paymentModes.map((mode) => (
                    <option key={mode.value} value={mode.value}>{mode.label}</option>
                  ))}
                </select>
              </label>
              {paymentMode === 'UPI' && (
                <UpiBankSelect
                  id="misc-bank"
                  bankId={bankId}
                  onChange={(id) => { setBankId(id); setError('') }}
                  disabled={saving}
                />
              )}
              {(paymentMode === 'ONLINE' || paymentMode === 'CHEQUE') && (
                <label className="nitya-field">
                  <span>Bank <b>*</b></span>
                  {loadingBanks ? (
                    <small>Loading bank accounts…</small>
                  ) : bankError ? (
                    <span className="nitya-inline-error" role="alert">{bankError}</span>
                  ) : (
                    <select
                      value={bankId}
                      required
                      onChange={(event) => { setBankId(event.currentTarget.value); setError('') }}
                      disabled={saving}
                    >
                      <option value="">Select bank</option>
                      {banks.map((bank) => (
                        <option key={bank.id} value={bank.id}>{bank.bankName} – {bank.branch}</option>
                      ))}
                    </select>
                  )}
                </label>
              )}
              {paymentMode === 'ONLINE' && (
                <label className="nitya-field">
                  <span>Transaction Reference</span>
                  <input
                    maxLength={120}
                    value={transactionReference}
                    onChange={(event) => setTransactionReference(event.currentTarget.value)}
                  />
                </label>
              )}
              {paymentMode === 'CHEQUE' && (
                <>
                  <label className="nitya-field">
                    <span>Cheque Number <b>*</b></span>
                    <input
                      required
                      maxLength={80}
                      value={chequeNumber}
                      onChange={(event) => setChequeNumber(event.currentTarget.value)}
                    />
                  </label>
                  <label className="nitya-field">
                    <span>Cheque Date <b>*</b></span>
                    <input
                      required
                      type="date"
                      value={chequeDate}
                      onChange={(event) => setChequeDate(event.currentTarget.value)}
                    />
                  </label>
                </>
              )}
              <label className="nitya-field">
                <span>
                  {paymentMode === 'CASH' ? 'Cash Received (Rs.)' : `${paymentModes.find((mode) => mode.value === paymentMode)?.label} Amount Received (Rs.)`}
                  {' '}<b>*</b>
                </span>
                <input
                  type="number"
                  min="0"
                  max={totalAmount}
                  step="0.01"
                  value={amountReceived}
                  onChange={(event) => setAmountReceived(event.currentTarget.value)}
                  required
                />
              </label>
              <div className="nitya-payment-balance">
                <span>Balance Amount</span>
                <strong>{rupees(balanceAmount)}</strong>
              </div>
            </div>
            <div className="nitya-booking-footer">
              <button className="secondary-button" type="button" onClick={() => { setError(''); setStep(2) }}>
                Previous
              </button>
              <button className="settings-primary-button" type="submit" disabled={saving || loadingItems || loadingBanks}>
                <Printer size={16} />
                {saving ? 'Saving receipt…' : 'Submit & Print'}
              </button>
            </div>
          </form>
        )}
      </section>

      {isNewSevedarOpen && (
        <div className="nitya-modal-backdrop" role="presentation">
          <section className="nitya-modal" role="dialog" aria-modal="true" aria-labelledby="misc-new-sevedar-title">
            <header className="nitya-modal-heading">
              <div>
                <span className="settings-eyebrow">SEVEDAR DIRECTORY</span>
                <h2 id="misc-new-sevedar-title">New Sevedar</h2>
              </div>
              <button className="table-action-button" type="button" onClick={() => setIsNewSevedarOpen(false)} aria-label="Close dialog" disabled={savingSevedar}>
                <X size={17} />
              </button>
            </header>
            <form onSubmit={submitNewSevedar}>
              <div className="nitya-form-grid nitya-modal-form-grid">
                <label className="nitya-field">
                  <span>First Name <b>*</b></span>
                  <input required maxLength={120} value={newSevedarForm.firstName} onChange={(event) => setNewSevedarForm((current) => ({ ...current, firstName: event.currentTarget.value }))} />
                </label>
                <label className="nitya-field">
                  <span>Last Name <b>*</b></span>
                  <input required maxLength={120} value={newSevedarForm.lastName} onChange={(event) => setNewSevedarForm((current) => ({ ...current, lastName: event.currentTarget.value }))} />
                </label>
                <label className="nitya-field">
                  <span>Primary Mobile <b>*</b></span>
                  <input required type="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} value={newSevedarForm.primaryMobile} onChange={(event) => setNewSevedarForm((current) => ({ ...current, primaryMobile: event.currentTarget.value.replace(/\D/g, '').slice(0, 10) }))} />
                  <small className="nitya-field-hint">Family members may share this mobile number.</small>
                </label>
                <label className="nitya-field nitya-field-wide">
                  <span>Address <b>*</b></span>
                  <input required maxLength={500} value={newSevedarForm.address} onChange={(event) => setNewSevedarForm((current) => ({ ...current, address: event.currentTarget.value }))} />
                </label>
              </div>
              {newSevedarError && <p className="api-error" role="alert">{newSevedarError}</p>}
              <footer className="nitya-modal-actions">
                <button className="secondary-button" type="button" onClick={() => setIsNewSevedarOpen(false)} disabled={savingSevedar}>Close</button>
                <button className="settings-primary-button" type="submit" disabled={savingSevedar}>
                  {savingSevedar ? 'Saving…' : 'Submit'}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}
    </main>
    <div className="nitya-seva-print-container" aria-hidden="true">
      {activeReceipt && <MiscellaneousReceiptPaper receipt={activeReceipt} />}
    </div>
    </>
  )
}
