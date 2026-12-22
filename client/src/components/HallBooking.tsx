'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, Printer } from 'lucide-react'
import Link from 'next/link'
import { getHalls, getHallCharges } from '@/services/hallSettings'
import { getHallBookedDates, createHallBooking } from '@/services/hallBookings'
import type { Hall, HallCharge } from '@/types/hallSettings'
import type { HallBookingPaymentMode } from '@/types/hallBooking'
import type { HallBooking as HallBookingRecord } from '@/types/hallBooking'
import { formatRupees } from '@/utils/currency'
import { getBanks } from '@/services/banks'
import HallBookingReceipt from '@/components/HallBookingReceipt'
import { flushSync } from 'react-dom'
import type { Bank } from '@/types/bank'

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const monthNames = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

function dateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export default function HallBooking() {
  const [month, setMonth] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })
  const [selectedDate, setSelectedDate] = useState('')
  const [bookedDates, setBookedDates] = useState<Record<string, string[]>>({})
  const [halls, setHalls] = useState<Hall[]>([])
  const [charges, setCharges] = useState<HallCharge[]>([])
  const [banks, setBanks] = useState<Bank[]>([])
  const [loadingMasters, setLoadingMasters] = useState(true)
  const [loadingCalendar, setLoadingCalendar] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [selectedHallIds, setSelectedHallIds] = useState<string[]>([])
  const [eventName, setEventName] = useState('')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [mobileNumber, setMobileNumber] = useState('')
  const [city, setCity] = useState('')
  const [pincode, setPincode] = useState('')
  const [address, setAddress] = useState('')
  const [comments, setComments] = useState('')
  const [paymentMode, setPaymentMode] = useState<HallBookingPaymentMode>('CASH')
  const [bankId, setBankId] = useState('')
  const [transactionReference, setTransactionReference] = useState('')
  const [chequeNumber, setChequeNumber] = useState('')
  const [chequeDate, setChequeDate] = useState('')
  const [amountPaid, setAmountPaid] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submittedReceipt, setSubmittedReceipt] = useState<HallBookingRecord | null>(null)
  const submissionInFlight = useRef(false)
  const idempotencyRequest = useRef<{ fingerprint: string; key: string } | null>(null)

  const loadCalendar = useCallback(async () => {
    setLoadingCalendar(true)
    const start = new Date(month.getFullYear(), month.getMonth(), 1)
    const end = new Date(month.getFullYear(), month.getMonth() + 1, 0)
    try {
      setBookedDates(await getHallBookedDates(dateKey(start), dateKey(end)))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load hall availability.')
    } finally {
      setLoadingCalendar(false)
    }
  }, [month])

  useEffect(() => {
    let active = true
    Promise.all([getHalls(), getHallCharges(), getBanks()])
      .then(([loadedHalls, loadedCharges, loadedBanks]) => {
        if (!active) return
        setHalls(loadedHalls)
        setCharges(loadedCharges)
        setBanks(loadedBanks.filter((bank) => bank.isActive))
      })
      .catch((requestError: unknown) => {
        if (!active) return
        setError(requestError instanceof Error ? requestError.message : 'Unable to load hall masters.')
      })
      .finally(() => {
        if (active) setLoadingMasters(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadCalendar()
  }, [loadCalendar])

  const calendarDays = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1)
    const last = new Date(month.getFullYear(), month.getMonth() + 1, 0)
    const leading = first.getDay()
    const total = leading + last.getDate()
    const weeks = Math.ceil(total / 7)
    const cells: Array<{ date: Date | null; key: string }> = []
    for (let index = 0; index < weeks * 7; index += 1) {
      const day = index - leading + 1
      const date = day >= 1 && day <= last.getDate()
        ? new Date(month.getFullYear(), month.getMonth(), day)
        : null
      cells.push({ date, key: date ? dateKey(date) : `blank-${index}` })
    }
    return cells
  }, [month])

  const totals = useMemo(() => {
    let rent = 0
    let cgst = 0
    let sgst = 0
    charges.forEach((charge) => {
      if (!selectedHallIds.includes(charge.hallId)) return
      rent += charge.amountRupees
      cgst += charge.amountRupees * (charge.cgstPercent ?? 0) / 100
      sgst += charge.amountRupees * (charge.sgstPercent ?? 0) / 100
    })
    rent = Math.round(rent * 100) / 100
    cgst = Math.round(cgst * 100) / 100
    sgst = Math.round(sgst * 100) / 100
    const total = Math.round((rent + cgst + sgst) * 100) / 100
    return { rent, cgst, sgst, total }
  }, [charges, selectedHallIds])

  const paidAmount = Number(amountPaid || 0)
  const balanceAmount = Math.max(0, Math.round((totals.total - (Number.isFinite(paidAmount) ? paidAmount : 0)) * 100) / 100)

  function resetBookingForm() {
    setSelectedHallIds([])
    setEventName('')
    setFirstName('')
    setLastName('')
    setMobileNumber('')
    setCity('')
    setPincode('')
    setAddress('')
    setComments('')
    setPaymentMode('CASH')
    setBankId('')
    setTransactionReference('')
    setChequeNumber('')
    setChequeDate('')
    setAmountPaid('')
    idempotencyRequest.current = null
  }

  function chooseDate(date: string) {
    setSelectedDate(date)
    resetBookingForm()
    setError('')
    setSuccess('')
  }

  function toggleHall(hallId: string) {
    setSelectedHallIds((current) =>
      current.includes(hallId)
        ? current.filter((id) => id !== hallId)
        : [...current, hallId],
    )
  }

  async function submitBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || submissionInFlight.current) return
    setError('')
    setSuccess('')
    if (!selectedDate) return
    if (!eventName.trim() || !firstName.trim() || !lastName.trim()) {
      setError('Event name, first name and last name are required.')
      return
    }
    if (!mobileNumber.trim() || !city.trim() || !address.trim()) {
      setError('Mobile number, city and address are required.')
      return
    }
    if (!selectedHallIds.length) {
      setError('Select at least one hall.')
      return
    }
    if (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount > totals.total) {
      setError('Amount paid must be between zero and the total payment.')
      return
    }
    if ((paymentMode === 'CHEQUE' || paymentMode === 'ONLINE' || paymentMode === 'POS') && !bankId) {
      setError('Select a bank for this payment mode.')
      return
    }
    const bookingInput = {
      bookingDate: selectedDate,
      eventName,
      firstName,
      lastName,
      mobileNumber,
      city,
      pincode,
      address,
      comments,
      hallIds: selectedHallIds,
      paymentMode,
      bankId: bankId || undefined,
      transactionReference: transactionReference || undefined,
      chequeNumber: chequeNumber || undefined,
      chequeDate: chequeDate || undefined,
      amountPaidRupees: paidAmount,
    }
    const fingerprint = JSON.stringify(bookingInput)
    if (idempotencyRequest.current?.fingerprint !== fingerprint) {
      idempotencyRequest.current = { fingerprint, key: crypto.randomUUID() }
    }
    submissionInFlight.current = true
    setSubmitting(true)
    let printScheduled = false
    try {
      const result = await createHallBooking({
        ...bookingInput,
        idempotencyKey: idempotencyRequest.current.key,
      })
      const savedMessage = `Booking saved successfully. Receipt: ${result.booking.receiptNumber}`
      setSuccess(savedMessage)
      flushSync(() => setSubmittedReceipt(result.booking))
      await loadCalendar()
      window.setTimeout(() => {
        document.body.classList.add('temple-receipt-printing')
        let printed = false
        try {
          window.print()
          printed = true
        } catch (printError) {
          setError(
            `Booking was saved, but the receipt could not be printed: ${
              printError instanceof Error ? printError.message : 'Unknown print error.'
            }`,
          )
        } finally {
          document.body.classList.remove('temple-receipt-printing')
          if (printed) {
            resetBookingForm()
            setSelectedDate('')
            setSubmittedReceipt(null)
            setSuccess(savedMessage)
          }
          setSubmitting(false)
          submissionInFlight.current = false
        }
      }, 120)
      printScheduled = true
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to save hall booking.')
    } finally {
      if (!printScheduled) {
        setSubmitting(false)
        submissionInFlight.current = false
      }
    }
  }

  return (
    <>
    <main className="page hall-booking-page">
      <Link className="back-link" href="/dashboard">
        <ArrowLeft size={16} /> Back to dashboard
      </Link>
      {!selectedDate ? (
        <section className="hall-calendar-card">
          <div className="hall-calendar-heading">
            <button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
              <ChevronLeft size={22} />
            </button>
            <div className="hall-calendar-month-picker" aria-label="Select calendar month and year">
              <select
                aria-label="Month"
                value={month.getMonth()}
                onChange={(event) => setMonth(new Date(month.getFullYear(), Number(event.currentTarget.value), 1))}
              >
                {monthNames.map((monthName, monthIndex) => (
                  <option key={monthName} value={monthIndex}>{monthName}</option>
                ))}
              </select>
              <select
                aria-label="Year"
                value={month.getFullYear()}
                onChange={(event) => setMonth(new Date(Number(event.currentTarget.value), month.getMonth(), 1))}
              >
                {Array.from({ length: 21 }, (_, index) => month.getFullYear() - 10 + index).map((year) => (
                  <option key={year} value={year}>{year}</option>
                ))}
              </select>
            </div>
            <button type="button" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
              <ChevronRight size={22} />
            </button>
          </div>
          {error && <p className="api-error" role="alert">{error}</p>}
          {success && <p className="form-success" role="status">{success}</p>}
          <div className="hall-calendar-grid">
            {weekdays.map((day) => <div className="hall-calendar-weekday" key={day}>{day}</div>)}
            {calendarDays.map(({ date, key }) => {
              if (!date) return <div className="hall-calendar-day hall-calendar-day-empty" key={key} />
              const keyDate = dateKey(date)
              const bookedHalls = bookedDates[keyDate] ?? []
              const fullyBooked = bookedHalls.length > 0 && bookedHalls.length >= halls.length
              return (
                <button
                  type="button"
                  key={key}
                  className={`hall-calendar-day${bookedHalls.length ? ' hall-calendar-day-booked' : ''}${fullyBooked ? ' hall-calendar-day-full' : ''}`}
                  onClick={() => chooseDate(keyDate)}
                >
                  <strong>{date.getDate()}</strong>
                  {bookedHalls.length > 0 && <span>{fullyBooked ? 'Fully booked' : 'Booked'}</span>}
                </button>
              )
            })}
          </div>
          {loadingCalendar && <p className="hall-calendar-loading">Loading availability...</p>}
        </section>
      ) : (
        <form className="hall-booking-form" onSubmit={(event) => void submitBooking(event)}>
          <div className="hall-form-heading">
            <button type="button" onClick={() => setSelectedDate('')}>
              <ChevronLeft size={16} /> Calendar
            </button>
            <div>
              <h1>{new Intl.DateTimeFormat('en-IN', { dateStyle: 'long' }).format(new Date(`${selectedDate}T00:00:00`))}</h1>
            </div>
          </div>

          {error && <p className="api-error" role="alert">{error}</p>}
          {success && <p className="form-success" role="status">{success}</p>}

          <div className="hall-booking-form-grid">
            <section className="hall-form-panel">
              <h2>Booking Details</h2>
              <div className="hall-form-fields">
                <label><span>Event Name *</span><input value={eventName} onChange={(event) => setEventName(event.target.value)} required /></label>
                <label><span>First Name *</span><input value={firstName} onChange={(event) => setFirstName(event.target.value)} required /></label>
                <label><span>Last Name *</span><input value={lastName} onChange={(event) => setLastName(event.target.value)} required /></label>
                <label><span>Mobile Number *</span><input value={mobileNumber} onChange={(event) => setMobileNumber(event.target.value)} inputMode="numeric" required /></label>
                <label><span>City *</span><input value={city} onChange={(event) => setCity(event.target.value)} required /></label>
                <label><span>Pincode</span><input value={pincode} onChange={(event) => setPincode(event.target.value)} /></label>
                <label className="hall-form-wide"><span>Address *</span><textarea value={address} onChange={(event) => setAddress(event.target.value)} required /></label>
                <label className="hall-form-wide"><span>Comments</span><textarea value={comments} onChange={(event) => setComments(event.target.value)} /></label>
              </div>
            </section>

            <section className="hall-form-panel">
              <h2>Hall Details</h2>
              {loadingMasters ? (
                <p className="coupon-empty-state">Loading halls...</p>
              ) : halls.length === 0 ? (
                <p className="coupon-empty-state">No halls configured in Hall Master.</p>
              ) : (
                <div className="hall-selection-list">
                  {halls.map((hall) => {
                    const hallCharges = charges.filter((charge) => charge.hallId === hall.id)
                    const alreadyBooked = (bookedDates[selectedDate] ?? []).includes(hall.id)
                    return (
                      <label className={`hall-selection-option${alreadyBooked ? ' hall-selection-disabled' : ''}`} key={hall.id}>
                        <input
                          type="checkbox"
                          checked={selectedHallIds.includes(hall.id)}
                          disabled={alreadyBooked}
                          onChange={() => toggleHall(hall.id)}
                        />
                        <span>
                          <strong>{hall.name}</strong>
                          <small>{hall.floorName}{alreadyBooked ? ' · Already booked' : ''}</small>
                          {hallCharges.map((charge) => (
                            <em key={charge.id}>
                              {charge.chargeName}: {formatRupees(charge.amountRupees)}
                              {' · '}CGST {charge.cgstPercent}% · SGST {charge.sgstPercent}%
                            </em>
                          ))}
                        </span>
                      </label>
                    )
                  })}
                </div>
              )}
              <div className="hall-rent-summary">
                <div><span>Rent</span><strong>{formatRupees(totals.rent)}</strong></div>
                <div><span>CGST</span><strong>{formatRupees(totals.cgst)}</strong></div>
                <div><span>SGST</span><strong>{formatRupees(totals.sgst)}</strong></div>
                <div><span>Total Payment</span><strong>{formatRupees(totals.total)}</strong></div>
              </div>
            </section>
          </div>

          <section className="hall-form-panel hall-payment-panel">
            <h2>Payment Details</h2>
            <div className="nitya-payment-grid">
              <label className="nitya-field">
                <span>Select Payment Mode *</span>
                <select value={paymentMode} onChange={(event) => setPaymentMode(event.target.value as HallBookingPaymentMode)}>
                  <option value="CASH">Cash</option>
                  <option value="CHEQUE">Cheque</option>
                  <option value="ONLINE">Online</option>
                  <option value="POS">POS</option>
                  <option value="ADVANCE_BOOKING">Advance Booking</option>
                  <option value="PARTIAL_PAYMENT">Partial Payment</option>
                </select>
              </label>
              {(paymentMode === 'CHEQUE' || paymentMode === 'ONLINE' || paymentMode === 'POS') && (
                <label className="nitya-field">
                  <span>Bank *</span>
                  <select value={bankId} onChange={(event) => setBankId(event.target.value)} required>
                    <option value="">Select bank</option>
                    {banks.map((bank) => <option key={bank.id} value={bank.id}>{bank.bankName}</option>)}
                  </select>
                </label>
              )}
              {paymentMode === 'CHEQUE' && (
                <>
                  <label className="nitya-field"><span>Cheque Number *</span><input value={chequeNumber} onChange={(event) => setChequeNumber(event.target.value)} required /></label>
                  <label className="nitya-field"><span>Cheque Date *</span><input type="date" value={chequeDate} onChange={(event) => setChequeDate(event.target.value)} required /></label>
                </>
              )}
              {(paymentMode === 'ONLINE' || paymentMode === 'POS') && (
                <label className="nitya-field"><span>Transaction Reference</span><input value={transactionReference} onChange={(event) => setTransactionReference(event.target.value)} /></label>
              )}
              <label className="nitya-field">
                <span>Cash Received / Amount Paid</span>
                <input type="number" min="0" step="0.01" max={totals.total} value={amountPaid} onChange={(event) => setAmountPaid(event.target.value)} />
              </label>
              <div className="nitya-payment-balance">
                <span>Balance Amount</span>
                <strong>{formatRupees(balanceAmount)}</strong>
              </div>
            </div>
          </section>

          <div className="hall-form-actions">
            <button
              className="secondary-button"
              type="button"
              disabled={submitting}
              onClick={() => {
                resetBookingForm()
                setSelectedDate('')
                setError('')
                setSuccess('')
              }}
            >
              Cancel
            </button>
            <button className="settings-primary-button" type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <span className="hall-submit-spinner" aria-hidden="true" />
                  Saving & printing…
                </>
              ) : (
                <>
                  <Printer size={15} /> Submit & Print
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </main>
    <div className="nitya-seva-print-container" aria-hidden="true">
      {submittedReceipt && <HallBookingReceipt booking={submittedReceipt} />}
    </div>
    </>
  )
}
