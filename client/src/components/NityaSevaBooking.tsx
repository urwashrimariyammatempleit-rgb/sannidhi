'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import {
  ArrowLeft,
  Check,
  Clock3,
  Plus,
  Printer,
  Search,
  Trash2,
  UserRoundPlus,
  X,
} from 'lucide-react'
import Link from 'next/link'
import NityaSevaReceipt from '@/components/NityaSevaReceipt'
import SevaSearchSelect from '@/components/SevaSearchSelect'
import UpiBankSelect from '@/components/UpiBankSelect'
import { getDeities } from '@/services/deities'
import { getNityaSevas } from '@/services/nityaSevas'
import { getShashwathaSevas } from '@/services/shashwathaSevas'
import {
  createNityaSevaBooking,
  createSevedar,
  getSevedarBookingHistory,
  searchSevedars,
} from '@/services/nityaSevaBooking'
import {
  createShashwathaSevaBooking,
  getShashwathaSevaBookingHistory,
} from '@/services/shashwathaSevaBooking'
import type { Deity } from '@/types/deity'
import type { NityaSeva } from '@/types/nityaSeva'
import type { ShashwathaSeva } from '@/types/shashwathaSeva'
import type {
  NewSevedar,
  NityaSevaBooking,
  NityaSevaPaymentMode,
  Sevedar,
} from '@/types/nityaSevaBooking'
import type { ShashwathaSevaBooking } from '@/types/shashwathaSevaBooking'

type SevaMasterRecord = (NityaSeva | ShashwathaSeva) & { isActive?: boolean }
type BookingRecord = NityaSevaBooking | ShashwathaSevaBooking
type BookingLine = {
  id: string
  deityId: string
  sevaId: string
  quantity: string
  performanceDate: string
  customAmountRupees: string
}

type NewSevedarForm = NewSevedar

const paymentModes: Array<{ value: NityaSevaPaymentMode; label: string }> = [
  { value: 'CASH', label: 'Cash' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'UPI', label: 'UPI' },
  { value: 'ADVANCE_BOOKING', label: 'Advance Booking' },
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

function todayInIndia(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

function newBookingLine(): BookingLine {
  return {
    id: crypto.randomUUID(),
    deityId: '',
    sevaId: '',
    quantity: '1',
    performanceDate: todayInIndia(),
    customAmountRupees: '',
  }
}

function fullName(sevedar: Pick<Sevedar, 'firstName' | 'lastName'>): string {
  return `${sevedar.firstName} ${sevedar.lastName}`.trim()
}

function rupees(amount: number): string {
  return `₹${amountFormatter.format(amount)}`
}

function lineAmount(line: BookingLine, masters: SevaMasterRecord[]): number {
  const master = masters.find((record) => record.id === line.sevaId)
  if (!master) return 0
  const quantity = Number(line.quantity)
  const unitAmount = master.isAmountEditable && line.customAmountRupees !== ''
    ? Number(line.customAmountRupees)
    : master.amount
  if (!Number.isSafeInteger(quantity) || quantity < 1 || !Number.isFinite(unitAmount)) return 0
  return quantity * unitAmount
}

export default function NityaSevaBooking({
  moduleType = 'nitya',
}: {
  moduleType?: 'nitya' | 'shashwatha'
}) {
  const isShashwatha = moduleType === 'shashwatha'
  const sevaName = isShashwatha ? 'Shashwatha Seva' : 'Nitya Seva'
  const [step, setStep] = useState(1)
  const [masters, setMasters] = useState<SevaMasterRecord[]>([])
  const [deities, setDeities] = useState<Deity[]>([])
  const [loadingMasters, setLoadingMasters] = useState(true)
  const [masterError, setMasterError] = useState('')
  const [sevedarSearch, setSevedarSearch] = useState('')
  const [searchResults, setSearchResults] = useState<Sevedar[]>([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [selectedSevedar, setSelectedSevedar] = useState<Sevedar | null>(null)
  const [sevaInNameOf, setSevaInNameOf] = useState('')
  const [isNewSevedarOpen, setIsNewSevedarOpen] = useState(false)
  const [newSevedarForm, setNewSevedarForm] = useState<NewSevedarForm>(emptyNewSevedar)
  const [savingSevedar, setSavingSevedar] = useState(false)
  const [newSevedarError, setNewSevedarError] = useState('')
  const [bookingLines, setBookingLines] = useState<BookingLine[]>([newBookingLine()])
  const [remarks, setRemarks] = useState('')
  const [sendPrasad, setSendPrasad] = useState('no')
  const [paymentMode, setPaymentMode] = useState<NityaSevaPaymentMode>('CASH')
  const [bankId, setBankId] = useState('')
  const [amountReceived, setAmountReceived] = useState('')
  const [bookingError, setBookingError] = useState('')
  const [savingBooking, setSavingBooking] = useState(false)
  const [isHistoryOpen, setIsHistoryOpen] = useState(false)
  const [history, setHistory] = useState<BookingRecord[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [activeReceipt, setActiveReceipt] = useState<BookingRecord | null>(null)
  const [successMessage, setSuccessMessage] = useState('')
  const [bookingCompleted, setBookingCompleted] = useState(false)
  const searchRequest = useRef(0)
  const submissionInFlight = useRef(false)
  const idempotencyRequest = useRef<{ fingerprint: string; key: string } | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([
      isShashwatha ? getShashwathaSevas() : getNityaSevas(),
      getDeities(),
    ])
      .then(([loadedMasters, loadedDeities]) => {
        if (!active) return
        setMasters(loadedMasters)
        setDeities(loadedDeities)
      })
      .catch((error: unknown) => {
        if (active) {
          setMasterError(
            error instanceof Error ? error.message : `Unable to load ${sevaName} master records.`,
          )
        }
      })
      .finally(() => {
        if (active) setLoadingMasters(false)
      })

    return () => {
      active = false
    }
  }, [isShashwatha, sevaName])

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
            setSelectedSevedar(exactMobile)
            setSevedarSearch(fullName(exactMobile))
            setSevaInNameOf(fullName(exactMobile))
            setSearchResults([])
            setSearchLoading(false)
            setSearchError('')
            setBookingError('')
            return
          }
          setSearchResults(results)
        })
        .catch((error: unknown) => {
          if (requestId === searchRequest.current) {
            setSearchError(
              error instanceof Error ? error.message : 'Unable to search Sevedar records.',
            )
          }
        })
        .finally(() => {
          if (requestId === searchRequest.current) setSearchLoading(false)
        })
    }, 250)

    return () => window.clearTimeout(timeout)
  }, [sevedarSearch, selectedSevedar])

  const activeMasters = useMemo(
    () => masters.filter((master) => master.isActive !== false),
    [masters],
  )
  const configuredDeities = useMemo(() => {
    const deityIds = new Set(activeMasters.map((master) => master.deityId))
    return deities.filter((deity) => deityIds.has(deity.id))
  }, [activeMasters, deities])
  const totalAmount = useMemo(
    () => bookingLines.reduce((total, line) => total + lineAmount(line, activeMasters), 0),
    [bookingLines, activeMasters],
  )
  const receivedAmount = amountReceived === '' ? 0 : Number(amountReceived)
  const balanceAmount = Math.max(0, totalAmount - receivedAmount)
  function chooseSevedar(sevedar: Sevedar) {
    setSelectedSevedar(sevedar)
    setSevedarSearch(fullName(sevedar))
    setSevaInNameOf(fullName(sevedar))
    setSearchResults([])
    setSearchLoading(false)
    setSearchError('')
    setBookingError('')
  }

  function updateNewSevedarField<K extends keyof NewSevedarForm>(
    field: K,
    value: NewSevedarForm[K],
  ) {
    setNewSevedarForm((current) => ({ ...current, [field]: value }))
  }

  function clearSevedarSelection() {
    setSelectedSevedar(null)
    setSevedarSearch('')
    setSearchResults([])
    setSearchLoading(false)
    setSevaInNameOf('')
    setHistory([])
  }

  function startNewBooking() {
    setStep(1)
    setSelectedSevedar(null)
    setSevedarSearch('')
    setSearchResults([])
    setSearchError('')
    setSearchLoading(false)
    setSevaInNameOf('')
    setBookingLines([newBookingLine()])
    setRemarks('')
    setSendPrasad('no')
    setPaymentMode('CASH')
    setBankId('')
    setAmountReceived('')
    setBookingError('')
    setSuccessMessage('')
    setBookingCompleted(false)
    setActiveReceipt(null)
    setHistory([])
    setIsHistoryOpen(false)
    idempotencyRequest.current = null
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
      setSuccessMessage('Sevedar saved and selected for this booking.')
      setBookingCompleted(false)
    } catch (error) {
      setNewSevedarError(
        error instanceof Error ? error.message : 'Unable to save the Sevedar record.',
      )
    } finally {
      setSavingSevedar(false)
    }
  }

  async function openHistory() {
    if (!selectedSevedar) return
    setIsHistoryOpen(true)
    setHistoryLoading(true)
    setHistoryError('')
    try {
      setHistory(
        isShashwatha
          ? await getShashwathaSevaBookingHistory(selectedSevedar.id)
          : await getSevedarBookingHistory(selectedSevedar.id),
      )
    } catch (error) {
      setHistoryError(
        error instanceof Error ? error.message : 'Unable to load booking history.',
      )
    } finally {
      setHistoryLoading(false)
    }
  }

  function updateLine(id: string, changes: Partial<BookingLine>) {
    setBookingLines((current) =>
      current.map((line) => (line.id === id ? { ...line, ...changes } : line)),
    )
    setBookingError('')
  }

  function nextFromSevedar() {
    if (!selectedSevedar) {
      setBookingError('Search for and select a Sevedar, or register a new one.')
      return
    }
    if (!sevaInNameOf.trim()) {
      setBookingError('Enter the name for whom this seva is being performed.')
      return
    }
    setBookingError('')
    setSuccessMessage('')
    setStep(2)
  }

  function nextFromSeva() {
    if (activeMasters.length === 0 || configuredDeities.length === 0) {
      setBookingError(`No active ${sevaName} records are configured. Add an active seva in Settings → Seva / Pooja Master before booking.`)
      return
    }
    for (const [index, line] of bookingLines.entries()) {
      const master = activeMasters.find((record) => record.id === line.sevaId)
      if (!master) {
        setBookingError(`Select a seva for entry ${index + 1}.`)
        return
      }
      if (master.deityId !== line.deityId) {
        setBookingError(`Select a seva belonging to the deity in entry ${index + 1}.`)
        return
      }
      if (!Number.isSafeInteger(Number(line.quantity)) || Number(line.quantity) < 1) {
        setBookingError(`Enter a whole quantity of at least 1 for entry ${index + 1}.`)
        return
      }
      if (!master.disableSevaDate && !line.performanceDate) {
        setBookingError(`Select a performance date for entry ${index + 1}.`)
        return
      }
      if (
        master.isAmountEditable &&
        line.customAmountRupees !== '' &&
        (!Number.isFinite(Number(line.customAmountRupees)) ||
          Number(line.customAmountRupees) < master.minimumAmount)
      ) {
        setBookingError(
          `Amount for ${master.sevaName} must be at least ${rupees(master.minimumAmount)}.`,
        )
        return
      }
    }
    if (!Number.isSafeInteger(Math.round(totalAmount * 100))) {
      setBookingError('The booking total is too large to process.')
      return
    }
    setAmountReceived(totalAmount.toFixed(2))
    setBookingError('')
    setStep(3)
  }

  async function submitBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedSevedar || savingBooking || submissionInFlight.current) return
    if (amountReceived === '' || !Number.isFinite(receivedAmount) || receivedAmount < 0) {
      setBookingError('Enter a valid amount received.')
      return
    }
    if (receivedAmount > totalAmount) {
      setBookingError('Amount received cannot exceed the total payment.')
      return
    }
    if (bookingLines.some((line) => !activeMasters.some((master) => master.id === line.sevaId))) {
      setBookingError('Select a seva for every booking entry.')
      return
    }

    if (paymentMode === 'UPI' && !bankId) {
      setBookingError('Select a bank for UPI payment.')
      return
    }

    const commonBookingInput = {
      sevedarId: selectedSevedar.id,
      sevaInNameOf: sevaInNameOf.trim(),
      remarks: remarks.trim(),
      sendPrasad: sendPrasad === 'yes',
      paymentMode,
      ...(paymentMode === 'UPI' ? { bankId } : {}),
      amountReceivedRupees: receivedAmount,
    }
    const nityaItems = bookingLines.map((line) => {
      const master = activeMasters.find((record) => record.id === line.sevaId)
      return {
        nityaSevaId: line.sevaId,
        quantity: Number(line.quantity),
        performanceDate: line.performanceDate || todayInIndia(),
        ...(master?.isAmountEditable && line.customAmountRupees !== ''
          ? { customAmountRupees: Number(line.customAmountRupees) }
          : {}),
      }
    })
    const shashwathaItems = bookingLines.map((line) => {
      const master = activeMasters.find((record) => record.id === line.sevaId)
      return {
        shashwathaSevaId: line.sevaId,
        quantity: Number(line.quantity),
        performanceDate: line.performanceDate || todayInIndia(),
        ...(master?.isAmountEditable && line.customAmountRupees !== ''
          ? { customAmountRupees: Number(line.customAmountRupees) }
          : {}),
      }
    })
    const fingerprint = JSON.stringify(
      isShashwatha
        ? { ...commonBookingInput, items: shashwathaItems }
        : { ...commonBookingInput, items: nityaItems },
    )
    if (idempotencyRequest.current?.fingerprint !== fingerprint) {
      idempotencyRequest.current = { fingerprint, key: crypto.randomUUID() }
    }

    submissionInFlight.current = true
    setSavingBooking(true)
    setBookingError('')
    let printScheduled = false
    try {
      const idempotencyKey = idempotencyRequest.current.key
      const result = isShashwatha
        ? await createShashwathaSevaBooking({
            ...commonBookingInput,
            idempotencyKey,
            items: shashwathaItems,
          })
        : await createNityaSevaBooking({
            ...commonBookingInput,
            idempotencyKey,
            items: nityaItems,
          })
      const confirmation = result.created
        ? `${sevaName} booking saved.`
        : 'This booking was already saved.'
      setSuccessMessage(confirmation)
      setBookingCompleted(true)
      flushSync(() => setActiveReceipt(result.booking))
      window.setTimeout(() => {
        document.body.classList.add('nitya-seva-receipt-printing')
        try {
          window.print()
        } finally {
          document.body.classList.remove('nitya-seva-receipt-printing')
          flushSync(() => {
            startNewBooking()
            setSavingBooking(false)
          })
          submissionInFlight.current = false
        }
      }, 100)
      printScheduled = true
    } catch (error) {
      setBookingError(
        error instanceof Error ? error.message : 'Unable to save the booking.',
      )
    } finally {
      if (!printScheduled) {
        submissionInFlight.current = false
        setSavingBooking(false)
      }
    }
  }

  return (
    <main className={`page nitya-seva-booking-page ${moduleType === 'nitya' ? 'nitya-seva-only' : ''}`}>
      <Link className="back-link" href="/dashboard">
        <ArrowLeft size={16} />
        Back to dashboard
      </Link>

      <header className="nitya-booking-heading">
        <div>
          <span className="settings-eyebrow">SEVA BOOKING</span>
          <h1>{sevaName}</h1>
          <p>Create a booking using the saved Sevedar and {sevaName} master records.</p>
        </div>
        {selectedSevedar && (
          <div className="nitya-heading-actions">
            {bookingCompleted && !activeReceipt && (
              <button className="secondary-button nitya-history-trigger" type="button" onClick={startNewBooking}>
                <Plus size={15} />
                New Booking
              </button>
            )}
            <button className="secondary-button nitya-history-trigger" type="button" onClick={() => void openHistory()}>
              <Clock3 size={15} />
              History
            </button>
          </div>
        )}
      </header>

      <nav className="nitya-booking-steps" aria-label="Booking steps">
        {[
          { number: 1, title: 'Sevedar Details' },
          { number: 2, title: 'Seva Details' },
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

      {masterError && <p className="api-error" role="alert">{masterError}</p>}
      {successMessage && !activeReceipt && (
        <p className="form-success" role="status">{successMessage}</p>
      )}
      {bookingError && <p className="api-error nitya-booking-error" role="alert">{bookingError}</p>}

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
                      setBookingError('')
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
              <label className="nitya-field">
                <span>Seva in Name Of <b>*</b></span>
                <input
                  value={sevaInNameOf}
                  onChange={(event) => setSevaInNameOf(event.currentTarget.value)}
                  disabled={!selectedSevedar}
                  maxLength={200}
                  placeholder="Name for whom the seva is performed"
                />
              </label>
            </div>
            <div className="nitya-booking-footer">
              <span className="nitya-inline-note">
                {selectedSevedar ? (
                  <>Selected: <strong>{fullName(selectedSevedar)}</strong></>
                ) : (
                  'Select a saved Sevedar to continue.'
                )}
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
                <h2>Seva Details</h2>
                <p>Choose deity and seva from the saved master records.</p>
              </div>
            </div>

            <label className="nitya-field nitya-step-sevedar">
              <span>Select Sevedar</span>
              <select value={selectedSevedar?.id ?? ''} disabled>
                {selectedSevedar && <option value={selectedSevedar.id}>{fullName(selectedSevedar)}</option>}
              </select>
            </label>

            {loadingMasters ? (
              <p className="nitya-empty-state" role="status">Loading deity and seva masters…</p>
            ) : activeMasters.length === 0 || configuredDeities.length === 0 ? (
              <div className="nitya-empty-state">
                <strong>No active {sevaName} records are configured.</strong>
                <span>Add an active seva in Settings → Seva / Pooja Master before making a booking.</span>
              </div>
            ) : (
              <div className="nitya-booking-lines">
                {bookingLines.map((line, index) => {
                  const availableSevas = activeMasters.filter((master) => master.deityId === line.deityId)
                  const selectedMaster = activeMasters.find((master) => master.id === line.sevaId)
                  const amount = lineAmount(line, activeMasters)
                  return (
                    <article className="nitya-booking-line" key={line.id}>
                      <div className="nitya-booking-line-heading">
                        <strong>Seva Entry {index + 1}</strong>
                        {bookingLines.length > 1 && (
                          <button
                            className="table-action-button delete-group-action"
                            type="button"
                            onClick={() => setBookingLines((current) => current.filter((entry) => entry.id !== line.id))}
                            aria-label={`Remove seva entry ${index + 1}`}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                      <div className="nitya-line-grid">
                        <label className="nitya-field">
                          <span>Select Deity <b>*</b></span>
                          <select
                            value={line.deityId}
                            onChange={(event) =>
                              updateLine(line.id, { deityId: event.currentTarget.value, sevaId: '', customAmountRupees: '' })
                            }
                          >
                            <option value="">Choose deity</option>
                            {configuredDeities.map((deity) => (
                              <option key={deity.id} value={deity.id}>
                                {deity.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="nitya-field">
                          <span>Seva to be Performed <b>*</b></span>
                          {!line.deityId ? (
                            <select disabled value="">
                              <option value="">Choose deity first</option>
                            </select>
                          ) : availableSevas.length === 0 ? (
                            <p className="nitya-empty-state" role="status">No Sevas available for this Deity.</p>
                          ) : (
                            <SevaSearchSelect
                              key={`${line.id}-${line.deityId}`}
                              options={availableSevas}
                              value={line.sevaId}
                              onSelect={(sevaId) => updateLine(line.id, { sevaId, customAmountRupees: '' })}
                            />
                          )}
                        </label>
                        <label className="nitya-field">
                          <span>Quantity <b>*</b></span>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={line.quantity}
                            onChange={(event) => updateLine(line.id, { quantity: event.currentTarget.value })}
                          />
                        </label>
                        <label className="nitya-field">
                          <span>Select Date {selectedMaster?.disableSevaDate ? '' : <b>*</b>}</span>
                          <input
                            type="date"
                            value={line.performanceDate}
                            disabled={selectedMaster?.disableSevaDate}
                            onChange={(event) => updateLine(line.id, { performanceDate: event.currentTarget.value })}
                          />
                        </label>
                        <label className="nitya-field">
                          <span>Amount (Rs.)</span>
                          {selectedMaster?.isAmountEditable ? (
                            <input
                              type="number"
                              min={selectedMaster.minimumAmount}
                              step="0.01"
                              value={line.customAmountRupees}
                              onChange={(event) => updateLine(line.id, { customAmountRupees: event.currentTarget.value })}
                              placeholder={`${selectedMaster.amount.toFixed(2)} (minimum ${selectedMaster.minimumAmount.toFixed(2)})`}
                            />
                          ) : (
                            <input value={selectedMaster ? amountFormatter.format(selectedMaster.amount) : ''} readOnly placeholder="Set by master" />
                          )}
                        </label>
                        <div className="nitya-line-total">
                          <span>Entry Total</span>
                          <strong>{rupees(amount)}</strong>
                        </div>
                      </div>
                    </article>
                  )
                })}
                <button className="nitya-add-entry" type="button" onClick={() => setBookingLines((current) => [...current, newBookingLine()])}>
                  <Plus size={16} />
                  Add seva entry
                </button>
              </div>
            )}

            <div className="nitya-additional-details">
              <label className="nitya-field">
                <span>Remarks</span>
                <textarea value={remarks} onChange={(event) => setRemarks(event.currentTarget.value)} maxLength={1000} rows={3} />
              </label>
              <label className="nitya-field nitya-prasad-field">
                <span>Send Prasad</span>
                <select value={sendPrasad} onChange={(event) => setSendPrasad(event.currentTarget.value)}>
                  <option value="no">No</option>
                  <option value="yes">Yes</option>
                </select>
              </label>
            </div>

            <div className="nitya-booking-total">
              <span>Combined Total</span>
              <strong>{rupees(totalAmount)}</strong>
            </div>
            <div className="nitya-booking-footer">
              <button className="secondary-button" type="button" onClick={() => { setBookingError(''); setStep(1) }}>
                Previous
              </button>
              <button
                className="settings-primary-button"
                type="button"
                onClick={nextFromSeva}
                disabled={loadingMasters || configuredDeities.length === 0}
              >
                Next
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <form onSubmit={submitBooking}>
            <div className="nitya-panel-heading">
              <div>
                <h2>Payment Details</h2>
                <p>Review the amount and record the payment received.</p>
              </div>
            </div>
            <div className="nitya-payment-summary">
              <div><span>Sevedar</span><strong>{selectedSevedar ? fullName(selectedSevedar) : '—'}</strong></div>
              <div><span>Seva entries</span><strong>{bookingLines.length}</strong></div>
              <div><span>Total Payment</span><strong>{rupees(totalAmount)}</strong></div>
            </div>
            <div className="nitya-payment-grid">
              <label className="nitya-field">
                <span>Select Payment Mode <b>*</b></span>
                <select
                  value={paymentMode}
                  onChange={(event) => {
                    const mode = event.currentTarget.value as NityaSevaPaymentMode
                    setPaymentMode(mode)
                    if (mode !== 'UPI') setBankId('')
                    setBookingError('')
                  }}
                >
                  {paymentModes.map((mode) => (
                    <option key={mode.value} value={mode.value}>{mode.label}</option>
                  ))}
                </select>
              </label>
              {paymentMode === 'UPI' && (
                <UpiBankSelect
                  id="nitya-bank"
                  bankId={bankId}
                  onChange={(id) => { setBankId(id); setBookingError('') }}
                  disabled={savingBooking}
                />
              )}
              <label className="nitya-field">
                <span>{paymentMode === 'UPI' ? 'UPI Amount Received (Rs.)' : paymentMode === 'CASH' ? 'Cash Received (Rs.)' : 'Amount Received (Rs.)'} <b>*</b></span>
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
              <button className="secondary-button" type="button" onClick={() => { setBookingError(''); setStep(2) }}>
                Previous
              </button>
              <button className="settings-primary-button" type="submit" disabled={savingBooking || loadingMasters}>
                <Printer size={16} />
                {savingBooking ? 'Saving booking…' : 'Submit & Print'}
              </button>
            </div>
          </form>
        )}
      </section>

      <div className="nitya-seva-print-container" aria-hidden="true">
        {activeReceipt && (
          <NityaSevaReceipt booking={activeReceipt} title={`${sevaName} Receipt`} />
        )}
      </div>

      {isNewSevedarOpen && (
        <div className="nitya-modal-backdrop" role="presentation">
          <section className="nitya-modal" role="dialog" aria-modal="true" aria-labelledby="new-sevedar-title">
            <header className="nitya-modal-heading">
              <div>
                <span className="settings-eyebrow">SEVEDAR DIRECTORY</span>
                <h2 id="new-sevedar-title">New Sevedar</h2>
              </div>
              <button className="table-action-button" type="button" onClick={() => setIsNewSevedarOpen(false)} aria-label="Close dialog" disabled={savingSevedar}>
                <X size={17} />
              </button>
            </header>
            <form onSubmit={submitNewSevedar}>
              <div className="nitya-form-grid nitya-modal-form-grid">
                <label className="nitya-field">
                  <span>First Name <b>*</b></span>
                  <input required maxLength={120} value={newSevedarForm.firstName} onChange={(event) => updateNewSevedarField('firstName', event.currentTarget.value)} />
                </label>
                <label className="nitya-field">
                  <span>Last Name <b>*</b></span>
                  <input required maxLength={120} value={newSevedarForm.lastName} onChange={(event) => updateNewSevedarField('lastName', event.currentTarget.value)} />
                </label>
                <label className="nitya-field">
                  <span>Primary Mobile <b>*</b></span>
                  <input required type="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} value={newSevedarForm.primaryMobile} onChange={(event) => updateNewSevedarField('primaryMobile', event.currentTarget.value.replace(/\D/g, '').slice(0, 10))} />
                  <small className="nitya-field-hint">Family members may share this mobile number.</small>
                </label>
                <label className="nitya-field nitya-field-wide">
                  <span>Address <b>*</b></span>
                  <input required maxLength={500} value={newSevedarForm.address} onChange={(event) => updateNewSevedarField('address', event.currentTarget.value)} />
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

      {isHistoryOpen && (
        <div className="nitya-modal-backdrop" role="presentation">
          <section className="nitya-modal nitya-history-modal" role="dialog" aria-modal="true" aria-labelledby="nitya-history-title">
            <header className="nitya-modal-heading">
              <div>
                <span className="settings-eyebrow">SEVEDAR HISTORY</span>
                <h2 id="nitya-history-title">{selectedSevedar ? fullName(selectedSevedar) : 'Booking History'}</h2>
              </div>
              <button className="table-action-button" type="button" onClick={() => setIsHistoryOpen(false)} aria-label="Close history">
                <X size={17} />
              </button>
            </header>
            {historyLoading ? (
              <p className="nitya-empty-state" role="status">Loading booking history…</p>
            ) : historyError ? (
              <p className="api-error" role="alert">{historyError}</p>
            ) : history.length === 0 ? (
              <div className="nitya-empty-state">
                <strong>No previous {sevaName} bookings</strong>
                <span>Past bookings for this Sevedar will appear here.</span>
              </div>
            ) : (
              <div className="nitya-history-table-wrap">
                <table className="nitya-history-table">
                  <thead>
                    <tr>
                      <th>Receipt No.</th>
                      <th>Booking Date</th>
                      <th>Seva</th>
                      <th>Deity</th>
                      <th>Amount</th>
                      <th>Payment Status</th>
                      <th>Receipt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((booking) => (
                      <tr key={booking.id}>
                        <td>{booking.receiptNumber}</td>
                        <td>{new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(booking.createdAt))}</td>
                        <td>{booking.items.map((item) => item.sevaName).join(', ')}</td>
                        <td>{booking.items.map((item) => item.deityName).join(', ')}</td>
                        <td>{rupees(booking.totalAmountRupees)}</td>
                        <td><span className={`nitya-history-status nitya-payment-${booking.payment.status.toLowerCase()}`}>{booking.payment.status}</span></td>
                        <td>
                          <button className="secondary-button nitya-view-receipt" type="button" onClick={() => setActiveReceipt(booking)}>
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
        </div>
      )}

      {activeReceipt && (
        <div className="nitya-modal-backdrop nitya-receipt-backdrop" role="presentation">
          <section className="nitya-receipt-modal" role="dialog" aria-modal="true" aria-label={`${sevaName} receipt`}>
            <header className="nitya-receipt-modal-heading">
              <strong>{activeReceipt.receiptNumber}</strong>
              <div>
                <button className="table-action-button" type="button" onClick={() => setActiveReceipt(null)} aria-label="Close receipt">
                  <X size={17} />
                </button>
              </div>
            </header>
            <NityaSevaReceipt booking={activeReceipt} title={`${sevaName} Receipt`} />
          </section>
        </div>
      )}
    </main>
  )
}
