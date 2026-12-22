'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  Check,
  Plus,
  Printer,
  Search,
  Trash2,
  UserRoundPlus,
  X,
} from 'lucide-react'
import { flushSync } from 'react-dom'
import Link from 'next/link'
import DonationReceipt from '@/components/DonationReceipt'
import UpiBankSelect from '@/components/UpiBankSelect'
import { createDonationBooking } from '@/services/donationBookings'
import { getDonationTypes } from '@/services/donationTypes'
import { createSevedar, searchSevedars } from '@/services/nityaSevaBooking'
import type {
  DonationBooking,
  NewDonationPaymentMode,
} from '@/types/donationBooking'
import type { DonationType } from '@/types/donationType'
import type { NewSevedar, Sevedar } from '@/types/nityaSevaBooking'

type DonationLine = {
  id: string
  donationTypeId: string
  amount: string
}

type NewSevedarForm = NewSevedar

const paymentModes: Array<{ value: NewDonationPaymentMode; label: string }> = [
  { value: 'CASH', label: 'Cash' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'UPI', label: 'UPI' },
  { value: 'POS', label: 'POS' },
]

const emptyNewSevedar: NewSevedarForm = {
  firstName: '',
  lastName: '',
  primaryMobile: '',
  address: '',
}

const amountFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function newDonationLine(): DonationLine {
  return {
    id: crypto.randomUUID(),
    donationTypeId: '',
    amount: '',
  }
}

function fullName(sevedar: Pick<Sevedar, 'firstName' | 'lastName'>): string {
  return `${sevedar.firstName} ${sevedar.lastName}`.trim()
}

function rupeesFromPaise(amountPaise: number): string {
  return `₹${amountFormatter.format(amountPaise / 100)}`
}

function amountPaiseFromInput(value: string): number | null {
  if (!value.trim()) return null
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount < 0) return null
  const amountPaise = Math.round(amount * 100)
  return Number.isSafeInteger(amountPaise) ? amountPaise : null
}

function lineAmountPaise(line: DonationLine): number {
  return amountPaiseFromInput(line.amount) ?? 0
}

function defaultDonationAmount(donationType: DonationType | undefined): string {
  return donationType && donationType.amount > 0
    ? donationType.amount.toFixed(2)
    : ''
}

export default function DonationBooking() {
  const [step, setStep] = useState(1)
  const [donationTypes, setDonationTypes] = useState<DonationType[]>([])
  const [loadingDonationTypes, setLoadingDonationTypes] = useState(true)
  const [masterError, setMasterError] = useState('')
  const [sevedarSearch, setSevedarSearch] = useState('')
  const [searchResults, setSearchResults] = useState<Sevedar[]>([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [selectedSevedar, setSelectedSevedar] = useState<Sevedar | null>(null)
  const [isNewSevedarOpen, setIsNewSevedarOpen] = useState(false)
  const [newSevedarForm, setNewSevedarForm] = useState<NewSevedarForm>(emptyNewSevedar)
  const [savingSevedar, setSavingSevedar] = useState(false)
  const [newSevedarError, setNewSevedarError] = useState('')
  const [donationLines, setDonationLines] = useState<DonationLine[]>([newDonationLine()])
  const [paymentMode, setPaymentMode] = useState<NewDonationPaymentMode>('CASH')
  const [bankId, setBankId] = useState('')
  const [remarks, setRemarks] = useState('')
  const [bookingError, setBookingError] = useState('')
  const [savingBooking, setSavingBooking] = useState(false)
  const [bookingCompleted, setBookingCompleted] = useState(false)
  const [successMessage, setSuccessMessage] = useState('')
  const [activeReceipt, setActiveReceipt] = useState<DonationBooking | null>(null)
  const searchRequest = useRef(0)
  const submissionInFlight = useRef(false)
  const idempotencyRequest = useRef<{ fingerprint: string; key: string } | null>(null)

  useEffect(() => {
    let active = true
    getDonationTypes()
      .then((records) => {
        if (active) setDonationTypes(records)
      })
      .catch((error: unknown) => {
        if (active) {
          setMasterError(
            error instanceof Error ? error.message : 'Unable to load Donation Type Master.',
          )
        }
      })
      .finally(() => {
        if (active) setLoadingDonationTypes(false)
      })

    return () => {
      active = false
    }
  }, [])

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
        .catch((error: unknown) => {
          if (requestId === searchRequest.current) {
            setSearchError(
              error instanceof Error ? error.message : 'Unable to search Donor records.',
            )
          }
        })
        .finally(() => {
          if (requestId === searchRequest.current) setSearchLoading(false)
        })
    }, 250)

    return () => window.clearTimeout(timeout)
  }, [sevedarSearch, selectedSevedar])

  const totalAmountPaise = useMemo(
    () => donationLines.reduce((total, line) => total + lineAmountPaise(line), 0),
    [donationLines],
  )

  function chooseSevedar(sevedar: Sevedar) {
    setSelectedSevedar(sevedar)
    setSevedarSearch(fullName(sevedar))
    setSearchResults([])
    setSearchLoading(false)
    setSearchError('')
    setBookingError('')
  }

  function clearSevedarSelection() {
    searchRequest.current += 1
    setSelectedSevedar(null)
    setSevedarSearch('')
    setSearchResults([])
    setSearchLoading(false)
    setSearchError('')
  }

  function updateNewSevedarField<K extends keyof NewSevedarForm>(
    field: K,
    value: NewSevedarForm[K],
  ) {
    setNewSevedarForm((current) => ({ ...current, [field]: value }))
  }

  function startNewDonation(receipt: DonationBooking | null = null) {
    setStep(1)
    setSelectedSevedar(null)
    setSevedarSearch('')
    setSearchResults([])
    setSearchLoading(false)
    setSearchError('')
    setNewSevedarForm(emptyNewSevedar)
    setNewSevedarError('')
    setDonationLines([newDonationLine()])
    setPaymentMode('CASH')
    setBankId('')
    setRemarks('')
    setBookingError('')
    setSuccessMessage('')
    setBookingCompleted(false)
    setActiveReceipt(receipt)
    setIsNewSevedarOpen(false)
    idempotencyRequest.current = null
    submissionInFlight.current = false
  }

  async function submitNewSevedar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (savingSevedar) return
    setSavingSevedar(true)
    setNewSevedarError('')
    try {
      const sevedar = await createSevedar({
        ...newSevedarForm,
        firstName: newSevedarForm.firstName.trim(),
        lastName: newSevedarForm.lastName.trim(),
        primaryMobile: newSevedarForm.primaryMobile.trim(),
        address: newSevedarForm.address.trim(),
      })
      chooseSevedar(sevedar)
      setNewSevedarForm(emptyNewSevedar)
      setIsNewSevedarOpen(false)
      setSuccessMessage('Donor saved and selected for this donation.')
    } catch (error) {
      setNewSevedarError(
        error instanceof Error ? error.message : 'Unable to save the Donor record.',
      )
    } finally {
      setSavingSevedar(false)
    }
  }

  function updateDonationLine(id: string, changes: Partial<DonationLine>) {
    setDonationLines((current) =>
      current.map((line) => (line.id === id ? { ...line, ...changes } : line)),
    )
    setBookingError('')
  }

  function nextFromSevedar() {
    if (!selectedSevedar) {
      setBookingError('Search for and select a Donor, or register a new one.')
      return
    }
    setBookingError('')
    setSuccessMessage('')
    setStep(2)
  }

  function nextFromDonation() {
    if (loadingDonationTypes) return
    if (donationTypes.length === 0) {
      setBookingError('No Donation Types are configured. Add one in Settings → Seva / Pooja Master.')
      return
    }
    for (const [index, line] of donationLines.entries()) {
      if (!donationTypes.some((record) => record.id === line.donationTypeId)) {
        setBookingError(`Select a Donation Type for entry ${index + 1}.`)
        return
      }
      if (amountPaiseFromInput(line.amount) === null) {
        setBookingError(`Enter a valid amount for donation entry ${index + 1}.`)
        return
      }
    }
    if (!Number.isSafeInteger(totalAmountPaise)) {
      setBookingError('The donation total is too large to process.')
      return
    }
    setBookingError('')
    setStep(3)
  }

  function printReceipt(booking: DonationBooking) {
    setActiveReceipt(booking)
    window.setTimeout(() => {
      document.body.classList.add('temple-receipt-printing')
      try {
        window.print()
      } finally {
        document.body.classList.remove('temple-receipt-printing')
      }
    }, 120)
  }

  async function submitDonation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (
      !selectedSevedar ||
      savingBooking ||
      bookingCompleted ||
      submissionInFlight.current
    ) {
      return
    }
    if (
      donationLines.some(
        (line) =>
          !donationTypes.some((donationType) => donationType.id === line.donationTypeId) ||
          amountPaiseFromInput(line.amount) === null,
      )
    ) {
      setBookingError('Select a Donation Type and enter a valid amount for every entry.')
      return
    }

    if (paymentMode === 'UPI' && !bankId) {
      setBookingError('Select a bank for UPI payment.')
      return
    }

    const bookingInput = {
      sevedarId: selectedSevedar.id,
      donationIn: 'AMOUNT' as const,
      remarks: remarks.trim(),
      paymentMode,
      ...(paymentMode === 'UPI' ? { bankId } : {}),
      items: donationLines.map((line) => ({
        donationTypeId: line.donationTypeId,
        amountRupees: (amountPaiseFromInput(line.amount) ?? 0) / 100,
      })),
    }
    const fingerprint = JSON.stringify(bookingInput)
    if (idempotencyRequest.current?.fingerprint !== fingerprint) {
      idempotencyRequest.current = { fingerprint, key: crypto.randomUUID() }
    }

    submissionInFlight.current = true
    setSavingBooking(true)
    setBookingError('')
    try {
      const result = await createDonationBooking({
        ...bookingInput,
        idempotencyKey: idempotencyRequest.current.key,
      })
      flushSync(() => setActiveReceipt(result.booking))
      printReceipt(result.booking)
      startNewDonation(result.booking)
    } catch (error) {
      setBookingError(error instanceof Error ? error.message : 'Unable to save the donation.')
    } finally {
      submissionInFlight.current = false
      setSavingBooking(false)
    }
  }

  return (
    <>
    <main className="page nitya-seva-booking-page donation-booking-page">
      <Link className="back-link" href="/dashboard">
        <ArrowLeft size={16} />
        Back to dashboard
      </Link>

      <header className="nitya-booking-heading">
        <div>
          <span className="settings-eyebrow">TEMPLE OPERATIONS</span>
          <h1>Donation</h1>
          <p>Register donations using the saved Donor and Donation Type Master records.</p>
        </div>
      </header>

      <>
        <nav className="nitya-booking-steps" aria-label="Donation steps">
            {[
              { number: 1, title: 'Donor Details' },
              { number: 2, title: 'Donation Details' },
              { number: 3, title: 'Payment Details' },
            ].map((item) => (
              <button
                className={`nitya-booking-step${step === item.number ? ' nitya-booking-step-active' : ''}${step > item.number ? ' nitya-booking-step-complete' : ''}`}
                key={item.number}
                type="button"
                onClick={() => {
                  if (item.number < step) {
                    setBookingError('')
                    setStep(item.number)
                  }
                }}
                disabled={item.number >= step || bookingCompleted}
                aria-current={step === item.number ? 'step' : undefined}
              >
                <span className="nitya-step-number">
                  {step > item.number ? <Check size={14} /> : item.number}
                </span>
                <span>{item.title}</span>
              </button>
            ))}
        </nav>

          {masterError && <p className="api-error" role="alert">{masterError}</p>}
          {successMessage && !activeReceipt && (
            <p className="form-success" role="status">{successMessage}</p>
          )}
          {bookingError && (
            <p className="api-error nitya-booking-error" role="alert">{bookingError}</p>
          )}

          <section className="nitya-booking-panel">
            {step === 1 && (
              <>
                <div className="nitya-panel-heading">
                  <div>
                    <h2>Donor Details</h2>
                    <p>Find an existing Donor or register a new one.</p>
                  </div>
                  <button
                    className="settings-primary-button"
                    type="button"
                    onClick={() => {
                      setNewSevedarError('')
                      setIsNewSevedarOpen(true)
                    }}
                    disabled={bookingCompleted}
                  >
                    <UserRoundPlus size={16} />
                    New Donor
                  </button>
                </div>

                <div className="nitya-sevedar-search">
                  <label className="nitya-field">
                    <span>Search Donor by Mobile / Name</span>
                    <div className="nitya-search-input">
                      <Search size={16} aria-hidden="true" />
                      <input
                        type="search"
                        value={sevedarSearch}
                        onChange={(event) => {
                          searchRequest.current += 1
                          setSelectedSevedar(null)
                          setSevedarSearch(event.currentTarget.value)
                          setSearchResults([])
                          setSearchLoading(false)
                          setSearchError('')
                          setBookingError('')
                        }}
                        placeholder="Enter donor mobile number or name"
                        autoComplete="off"
                        disabled={bookingCompleted}
                      />
                      {selectedSevedar && (
                        <button
                          type="button"
                          onClick={clearSevedarSelection}
                          aria-label="Clear selected Donor"
                        >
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
                    <div className="nitya-search-results" role="listbox" aria-label="Matching Donors">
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
                            <small>
                              {sevedar.primaryMobile} · {sevedar.address || 'No address saved'}
                            </small>
                          </span>
                          <span className="nitya-select-label">Select</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {!selectedSevedar &&
                    sevedarSearch.trim().length >= 2 &&
                    !searchLoading &&
                    searchResults.length === 0 &&
                    !searchError && (
                      <p className="nitya-inline-note">
                        No matching Donor found. Register a new Donor if needed.
                      </p>
                    )}
                </div>

                <div className="nitya-form-grid">
                  <label className="nitya-field">
                    <span>First Name</span>
                    <input
                      className={selectedSevedar ? 'booking-selected-contact-value' : undefined}
                      value={selectedSevedar?.firstName ?? ''}
                      readOnly
                      placeholder="Select a Donor"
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
                  <label className="nitya-field nitya-field-wide">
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
                    {selectedSevedar
                      ? `Selected: ${fullName(selectedSevedar)}`
                      : 'Select a saved Donor to continue.'}
                  </span>
                  <button
                    className="settings-primary-button"
                    type="button"
                    onClick={nextFromSevedar}
                    disabled={bookingCompleted}
                  >
                    Next
                  </button>
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div className="nitya-panel-heading">
                  <div>
                    <h2>Donation Details</h2>
                    <p>Enter each donation amount and choose how the payment was received.</p>
                  </div>
                </div>

                <label className="nitya-field nitya-step-sevedar">
                  <span>Donor</span>
                  <select value={selectedSevedar?.id ?? ''} disabled>
                    {selectedSevedar && (
                      <option value={selectedSevedar.id}>{fullName(selectedSevedar)}</option>
                    )}
                  </select>
                </label>

                <label className="nitya-field donation-in-field">
                  <span>Donation In <b>*</b></span>
                  <select defaultValue="AMOUNT">
                    <option value="AMOUNT">Amount</option>
                  </select>
                </label>

                {loadingDonationTypes ? (
                  <p className="nitya-empty-state" role="status">Loading Donation Type Master…</p>
                ) : donationTypes.length === 0 ? (
                  <div className="nitya-empty-state">
                    <strong>No Donation Types are configured.</strong>
                    <span>
                      Add Donation Types in Settings → Seva / Pooja Master before booking.
                    </span>
                  </div>
                ) : (
                  <div className="nitya-booking-lines">
                    {donationLines.map((line, index) => {
                      const selectedType = donationTypes.find(
                        (record) => record.id === line.donationTypeId,
                      )
                      const entryTotal = lineAmountPaise(line)
                      return (
                        <article className="nitya-booking-line donation-entry-line" key={line.id}>
                          <div className="nitya-booking-line-heading">
                            <strong>Donation Entry {index + 1}</strong>
                            {donationLines.length > 1 && (
                              <button
                                className="table-action-button delete-group-action"
                                type="button"
                                onClick={() =>
                                  setDonationLines((current) =>
                                    current.filter((entry) => entry.id !== line.id),
                                  )
                                }
                                aria-label={`Remove donation entry ${index + 1}`}
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                          <div className="nitya-line-grid donation-line-grid">
                            <label className="nitya-field">
                              <span>Donation For <b>*</b></span>
                              <select
                                value={line.donationTypeId}
                                onChange={(event) => {
                                  const donationTypeId = event.currentTarget.value
                                  const nextType = donationTypes.find(
                                    (record) => record.id === donationTypeId,
                                  )
                                  updateDonationLine(line.id, {
                                    donationTypeId,
                                    amount: defaultDonationAmount(nextType),
                                  })
                                }}
                              >
                                <option value="">Select</option>
                                {donationTypes.map((donationType) => (
                                  <option key={donationType.id} value={donationType.id}>
                                    {donationType.donationType}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="nitya-field">
                              <span>Amount (Rs.) <b>*</b></span>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={line.amount}
                                onChange={(event) =>
                                  updateDonationLine(line.id, {
                                    amount: event.currentTarget.value,
                                  })
                                }
                                placeholder={
                                  selectedType?.amount
                                    ? 'Enter amount'
                                    : 'Enter actual amount'
                                }
                                required
                              />
                            </label>
                            {index === donationLines.length - 1 && (
                              <button
                                className="settings-primary-button donation-add-entry"
                                type="button"
                                onClick={() =>
                                  setDonationLines((current) => [...current, newDonationLine()])
                                }
                                aria-label="Add donation entry"
                                title="Add donation entry"
                              >
                                <Plus size={18} />
                              </button>
                            )}
                          </div>
                          <div className="nitya-line-total donation-entry-total">
                            <span>Entry Total</span>
                            <strong>{rupeesFromPaise(entryTotal)}</strong>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                )}

                <div className="nitya-booking-total donation-combined-total">
                  <span>Total Donation Amount</span>
                  <strong>{rupeesFromPaise(totalAmountPaise)}</strong>
                </div>
                <label className="nitya-field donation-remarks-field">
                  <span>Remarks / Comments</span>
                  <textarea
                    maxLength={2000}
                    rows={3}
                    value={remarks}
                    onChange={(event) => setRemarks(event.currentTarget.value)}
                    placeholder="Add any donation notes"
                  />
                </label>

                <div className="nitya-booking-footer">
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => {
                      setBookingError('')
                      setStep(1)
                    }}
                  >
                    Previous
                  </button>
                  <button
                    className="settings-primary-button"
                    type="button"
                    onClick={nextFromDonation}
                    disabled={loadingDonationTypes || donationTypes.length === 0}
                  >
                    Next
                  </button>
                </div>
              </>
            )}

            {step === 3 && (
              <form onSubmit={submitDonation}>
                <div className="nitya-panel-heading">
                  <div>
                    <h2>Payment Details</h2>
                    <p>Review the payment details before saving this donation.</p>
                  </div>
                </div>
                <div className="nitya-payment-summary donation-payment-review">
                  <div>
                    <span>Donor</span>
                    <strong>{selectedSevedar ? fullName(selectedSevedar) : '—'}</strong>
                  </div>
                  <div>
                    <span>Donation Entries</span>
                    <strong>{donationLines.length}</strong>
                  </div>
                  <div>
                    <span>Total Donation Amount</span>
                    <strong>{rupeesFromPaise(totalAmountPaise)}</strong>
                  </div>
                  <div>
                    <span>Payment Type</span>
                    <strong>{paymentModes.find((mode) => mode.value === paymentMode)?.label}</strong>
                  </div>
                </div>
                {remarks.trim() && (
                  <p className="donation-review-remarks">
                    <strong>Remarks:</strong> {remarks.trim()}
                  </p>
                )}
                <fieldset className="donation-payment-type">
                  <legend>Payment Type <b>*</b></legend>
                  <div className="donation-payment-options">
                    {paymentModes.map((mode) => (
                      <label key={mode.value}>
                        <input
                          type="checkbox"
                          checked={paymentMode === mode.value}
                          disabled={savingBooking}
                          onChange={(event) => {
                            if (event.currentTarget.checked) {
                              setPaymentMode(mode.value)
                              if (mode.value !== 'UPI') setBankId('')
                              setBookingError('')
                            }
                          }}
                        />
                        {mode.label}
                      </label>
                    ))}
                  </div>
                  {paymentMode === 'UPI' && (
                    <UpiBankSelect
                      id="donation-bank"
                      bankId={bankId}
                      onChange={(id) => { setBankId(id); setBookingError('') }}
                      disabled={savingBooking}
                    />
                  )}
                  <label className="nitya-field">
                    <span>{paymentMode === 'UPI' ? 'UPI Amount Received (Rs.)' : paymentMode === 'CASH' ? 'Cash Received (Rs.)' : 'Amount Received (Rs.)'}</span>
                    <input type="text" value={(totalAmountPaise / 100).toFixed(2)} readOnly />
                  </label>
                  <div className="nitya-payment-balance">
                    <span>Balance Amount</span>
                    <strong>{rupeesFromPaise(0)}</strong>
                  </div>
                </fieldset>
                <div className="nitya-booking-footer">
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => {
                      setBookingError('')
                      setStep(2)
                    }}
                    disabled={savingBooking}
                  >
                    Previous
                  </button>
                  <button
                    className="settings-primary-button"
                    type="submit"
                    disabled={savingBooking || bookingCompleted || loadingDonationTypes}
                  >
                    <Printer size={16} />
                    {savingBooking ? 'Saving donation…' : 'Save & Generate Receipt'}
                  </button>
                </div>
              </form>
            )}
          </section>
      </>

      {isNewSevedarOpen && (
        <div className="nitya-modal-backdrop" role="presentation">
          <section
            className="nitya-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="donation-new-sevedar-title"
          >
            <header className="nitya-modal-heading">
              <div>
                <span className="settings-eyebrow">DONOR DIRECTORY</span>
                <h2 id="donation-new-sevedar-title">New Donor</h2>
              </div>
              <button
                className="table-action-button"
                type="button"
                onClick={() => setIsNewSevedarOpen(false)}
                aria-label="Close dialog"
                disabled={savingSevedar}
              >
                <X size={17} />
              </button>
            </header>
            <form onSubmit={submitNewSevedar}>
              <div className="nitya-form-grid nitya-modal-form-grid">
                <label className="nitya-field">
                  <span>First Name <b>*</b></span>
                  <input
                    required
                    maxLength={120}
                    value={newSevedarForm.firstName}
                    onChange={(event) => updateNewSevedarField('firstName', event.currentTarget.value)}
                  />
                </label>
                <label className="nitya-field">
                  <span>Last Name <b>*</b></span>
                  <input
                    required
                    maxLength={120}
                    value={newSevedarForm.lastName}
                    onChange={(event) => updateNewSevedarField('lastName', event.currentTarget.value)}
                  />
                </label>
                <label className="nitya-field">
                  <span>Primary Mobile <b>*</b></span>
                  <input
                    required
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]{10}"
                    maxLength={10}
                    value={newSevedarForm.primaryMobile}
                    onChange={(event) =>
                      updateNewSevedarField(
                        'primaryMobile',
                        event.currentTarget.value.replace(/\D/g, '').slice(0, 10),
                      )
                    }
                  />
                  <small className="nitya-field-hint">Family members may share this mobile number.</small>
                </label>
                <label className="nitya-field nitya-field-wide">
                  <span>Address <b>*</b></span>
                  <input
                    required
                    maxLength={500}
                    value={newSevedarForm.address}
                    onChange={(event) => updateNewSevedarField('address', event.currentTarget.value)}
                  />
                </label>
              </div>
              {newSevedarError && <p className="api-error" role="alert">{newSevedarError}</p>}
              <footer className="nitya-modal-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => setIsNewSevedarOpen(false)}
                  disabled={savingSevedar}
                >
                  Close
                </button>
                <button
                  className="settings-primary-button"
                  type="submit"
                  disabled={savingSevedar}
                >
                  {savingSevedar ? 'Saving…' : 'Submit'}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}

      {activeReceipt && (
        <div className="nitya-modal-backdrop nitya-receipt-backdrop" role="presentation">
          <section
            className="nitya-receipt-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Donation receipt"
          >
            <header className="nitya-receipt-modal-heading">
              <strong>{activeReceipt.receiptNumber}</strong>
              <div>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => printReceipt(activeReceipt)}
                >
                  <Printer size={15} />
                  Print Receipt
                </button>
                <button
                  className="table-action-button"
                  type="button"
                  onClick={() => setActiveReceipt(null)}
                  aria-label="Close receipt"
                >
                  <X size={17} />
                </button>
              </div>
            </header>
            <DonationReceipt booking={activeReceipt} />
          </section>
        </div>
      )}
    </main>
    <div className="nitya-seva-print-container" aria-hidden="true">
      {activeReceipt && <DonationReceipt booking={activeReceipt} />}
    </div>
    </>
  )
}
