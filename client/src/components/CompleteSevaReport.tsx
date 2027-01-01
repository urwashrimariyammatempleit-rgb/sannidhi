'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Download, Printer, RotateCcw, Search } from 'lucide-react'
import { getCoupons, getCouponTransactions } from '@/services/coupons'
import { getDeities } from '@/services/deities'
import { getDonationBookings } from '@/services/donationBookings'
import { getDonationTypes } from '@/services/donationTypes'
import { getMiscellaneousReceipts } from '@/services/miscellaneousReceipts'
import { miscellaneousReceiptItemsApi } from '@/services/namedMasters'
import { getNityaSevaBookingsForReport } from '@/services/nityaSevaBooking'
import { getNityaSevas } from '@/services/nityaSevas'
import { getShashwathaSevaBookingsForReport } from '@/services/shashwathaSevaBooking'
import { getShashwathaSevas } from '@/services/shashwathaSevas'
import type { Coupon } from '@/types/coupon'
import type { Deity } from '@/types/deity'
import type { DonationType } from '@/types/donationType'
import type { NamedMasterEntry } from '@/types/namedMaster'
import type { NityaSeva } from '@/types/nityaSeva'
import type { ShashwathaSeva } from '@/types/shashwathaSeva'
import type { SalesTransaction } from '@/types/sales'
import { getHallBookings } from '@/services/hallBookings'
import { getSalesTransactions } from '@/services/sales'
import { formatRupees } from '@/utils/currency'

type Category = 'nitya' | 'shashwatha' | 'donation' | 'miscellaneous' | 'coupons' | 'hall' | 'photo'

type PaymentTotals = {
  cash: number
  cheque: number
  online: number
  pos: number
  upi: number
  other: number
  total: number
}

type CompleteRow = {
  id: string
  category: Category
  receiptNumber: string
  createdAt: string
  devoteeName: string
  mobile: string
  sevaName: string
  quantity: number
  receiptAmount: number
  mode: string
  bankName: string
  status: string
  cancellationReason?: string
  cancelledAt?: string
  hallDetails?: Array<{
    hallName: string
    floorName: string
    chargeName: string
    baseAmountRupees: number
    cgstAmountRupees: number
    sgstAmountRupees: number
    lineTotalRupees: number
  }>
  hallBookingDate?: string
  hallEventName?: string
  deityId: string
  deityName: string
  sevaKey: string
  payment: PaymentTotals
  summaryItems: Array<{
    deityId: string
    deityName: string
    sevaName: string
    quantity: number
    amount: number
    unitPriceRupees?: number
    sevaKey: string
    tokenPrefix?: string
    tokenNumber?: number
  }>
  amountPaid?: number
  balanceAmount?: number
}

type SummaryRow = {
  key: string
  deity: string
  sevaName: string
  quantity: number
  sevaAmount: number
  bhatCommission: number
}

function distributeAmountByItemWeights(amount: number, itemAmounts: number[]): number[] {
  const totalCents = Math.round(amount * 100)
  const itemWeights = itemAmounts.map((itemAmount) => Math.max(0, Math.round(itemAmount * 100)))
  const totalWeight = itemWeights.reduce((sum, weight) => sum + weight, 0)
  let cumulativeWeight = 0
  let allocatedCents = 0

  return itemWeights.map((weight, index) => {
    cumulativeWeight += totalWeight > 0 ? weight : 1
    const cumulativeCents = index === itemWeights.length - 1
      ? totalCents
      : Math.round(totalCents * cumulativeWeight / (totalWeight || itemWeights.length))
    const itemCents = cumulativeCents - allocatedCents
    allocatedCents = cumulativeCents
    return itemCents / 100
  })
}

function distributePaymentByItems(
  payment: PaymentTotals,
  items: Array<{ amount: number }>,
): PaymentTotals[] {
  const paymentFields: Array<Exclude<keyof PaymentTotals, 'total'>> = [
    'cash', 'cheque', 'online', 'pos', 'upi', 'other',
  ]
  const payments = items.map(() => emptyPayment())
  for (const field of paymentFields) {
    const allocations = distributeAmountByItemWeights(
      payment[field] ?? 0,
      items.map((item) => item.amount),
    )
    allocations.forEach((amount, index) => {
      payments[index][field] = amount
    })
  }
  payments.forEach((itemPayment) => {
    itemPayment.total = [
      itemPayment.cash, itemPayment.cheque, itemPayment.online,
      itemPayment.pos, itemPayment.upi, itemPayment.other,
    ].reduce((sum, amount) => sum + Math.round(amount * 100), 0) / 100
  })
  return payments
}

function addPaymentTotals(target: PaymentTotals, source: PaymentTotals): void {
  const paymentFields: Array<Exclude<keyof PaymentTotals, 'total'>> = [
    'cash', 'cheque', 'online', 'pos', 'upi', 'other',
  ]
  paymentFields.forEach((field) => {
    target[field] = (Math.round(target[field] * 100) + Math.round(source[field] * 100)) / 100
  })
  target.total = paymentFields.reduce((sum, field) => sum + Math.round(target[field] * 100), 0) / 100
}

function couponReportRows(
  rows: CompleteRow[],
  formatAmount: (amount: number) => string,
): CompleteRow[] {
  return rows.flatMap((row) => {
    if (row.category !== 'coupons' || row.summaryItems.length === 0) return [row]

    const payments = distributePaymentByItems(row.payment, row.summaryItems)

    return row.summaryItems.map((item, index) => ({
      ...row,
      id: `${row.id}:${index}`,
      sevaName: `${item.sevaName} @ ${formatAmount(
        item.unitPriceRupees ?? item.amount / Math.max(item.quantity, 1),
      )} x${item.quantity}`,
      quantity: item.quantity,
      receiptAmount: item.amount,
      deityId: item.deityId,
      deityName: item.deityName,
      sevaKey: item.sevaKey,
      payment: payments[index],
      summaryItems: [item],
    }))
  })
}

type AppliedFilters = {
  fromDate: string
  toDate: string
  deityId: string
  sevaKey: string
}

function summaryItemsForFilters(row: CompleteRow, filters: AppliedFilters) {
  return row.summaryItems.filter((item) =>
    (filters.deityId === 'all' || item.deityId === filters.deityId) &&
    (filters.sevaKey === 'all' || item.sevaKey === filters.sevaKey),
  )
}

const categoryLabels: Record<Category, string> = {
  nitya: 'Nitya Seva',
  shashwatha: 'Shashwatha Seva',
  donation: 'Donation',
  miscellaneous: 'Miscellaneous',
  coupons: 'Coupons',
  hall: 'Hall Booking',
  photo: 'Photo Sales',
}

const receiptHeadings = [
  'Receipt Number', 'Receipt Date', 'Devotee Name', 'Mobile Number',
  'Seva / Donation / Item', 'Quantity', 'Receipt Amount', 'Cash', 'Cheque',
  'Cheque Details', 'Online', 'Transaction Details', 'UPI', 'POS', 'Other',
  'Status', 'Cancellation Reason', 'Cancellation Date', 'Rashi', 'Gothra', 'Nakshatra',
]

function completeSevaReceiptHeadings(category: Category): string[] {
  return category === 'nitya'
    ? [
      receiptHeadings[0],
      receiptHeadings[1],
      'Token Number',
      ...receiptHeadings.slice(2, 18),
    ]
    : receiptHeadings
}

function sortNityaSevaRowsByToken(rows: CompleteRow[]): CompleteRow[] {
  const firstTokenNumber = (row: CompleteRow) => row.summaryItems.reduce<number | undefined>(
    (smallest, item) => item.tokenNumber === undefined
      ? smallest
      : smallest === undefined ? item.tokenNumber : Math.min(smallest, item.tokenNumber),
    undefined,
  )

  return [...rows].sort((left, right) => {
    const leftToken = firstTokenNumber(left)
    const rightToken = firstTokenNumber(right)
    if (leftToken === undefined) return rightToken === undefined ? 0 : 1
    if (rightToken === undefined) return -1
    return leftToken - rightToken
  })
}

function completeSevaReceiptRows(
  category: Category,
  rows: CompleteRow[],
  formatAmount: (amount: number) => string,
  formatReceiptDateTime: (value: string) => string,
  getModeDetails: (row: CompleteRow) => string,
): unknown[][] {
  const reportRows = category === 'coupons'
    ? couponReportRows(rows, formatAmount)
    : category === 'nitya'
      ? sortNityaSevaRowsByToken(rows)
      : rows
  return reportRows.map((row) => {
    const values: unknown[] = [
      row.receiptNumber,
      formatReceiptDateTime(row.createdAt),
      row.devoteeName,
      row.mobile,
      row.sevaName,
      row.quantity,
      row.receiptAmount,
      row.status === 'CANCELLED' ? 0 : row.payment.cash,
      row.status === 'CANCELLED' ? 0 : row.payment.cheque,
      row.status === 'CANCELLED' ? '' : row.mode === 'CHEQUE' ? getModeDetails(row) : '',
      row.status === 'CANCELLED' ? 0 : row.payment.online,
      row.status === 'CANCELLED' ? '' : row.mode === 'ONLINE' || row.mode === 'POS' ? getModeDetails(row) : '',
      row.status === 'CANCELLED' ? 0 : row.payment.upi,
      row.status === 'CANCELLED' ? 0 : row.payment.pos,
      row.status === 'CANCELLED' ? 0 : row.payment.other,
      row.status,
      row.cancellationReason ?? '',
      row.cancelledAt ? formatReceiptDateTime(row.cancelledAt) : '',
      '',
      '',
      '',
    ]

    if (category !== 'nitya') return values
    const tokenNumbers = row.summaryItems
      .flatMap((item) => item.tokenNumber === undefined ? [] : [item.tokenNumber])
      .sort((left, right) => left - right)
      .map((tokenNumber) => `DN-${String(tokenNumber).padStart(3, '0')}`)
      .join(', ')
    return [values[0], values[1], tokenNumbers, ...values.slice(2, 18)]
  })
}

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

function formatDateTime(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(date)
}

function formatDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00+05:30`)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(date).replace(/\//g, '-')
}

function emptyPayment(): PaymentTotals {
  return { cash: 0, cheque: 0, online: 0, pos: 0, upi: 0, other: 0, total: 0 }
}

function paymentTotals(mode: string, amount: number): PaymentTotals {
  const totals = emptyPayment()
  const normalized = mode.trim().toUpperCase()
  if (normalized === 'CASH') totals.cash = amount
  else if (normalized === 'CHEQUE') totals.cheque = amount
  else if (normalized === 'ONLINE') totals.online = amount
  else if (normalized === 'POS') totals.pos = amount
  else if (normalized === 'UPI') totals.upi = amount
  else totals.other = amount
  totals.total = amount
  return totals
}

function normalizeCouponMode(mode: string): string {
  return mode === 'cash' ? 'CASH' : mode === 'upi' ? 'UPI' : mode.toUpperCase()
}

function fullName(sevedar: { firstName: string; lastName: string }): string {
  return `${sevedar.firstName} ${sevedar.lastName}`.trim() || '—'
}

export default function CompleteSevaReport() {
  const [today] = useState(() => templeDateKey(new Date().toISOString()))
  const [fromDate, setFromDate] = useState(today)
  const [toDate, setToDate] = useState(today)
  const [deityId, setDeityId] = useState('all')
  const [sevaKey, setSevaKey] = useState('all')
  const [appliedFilters, setAppliedFilters] = useState<AppliedFilters>({
    fromDate: today,
    toDate: today,
    deityId: 'all',
    sevaKey: 'all',
  })
  const [rows, setRows] = useState<CompleteRow[]>([])
  const [deities, setDeities] = useState<Deity[]>([])
  const [nityaSevas, setNityaSevas] = useState<NityaSeva[]>([])
  const [shashwathaSevas, setShashwathaSevas] = useState<ShashwathaSeva[]>([])
  const [donationTypes, setDonationTypes] = useState<DonationType[]>([])
  const [miscellaneousItems, setMiscellaneousItems] = useState<NamedMasterEntry[]>([])
  const [coupons, setCoupons] = useState<Coupon[]>([])
  const [photoTransactions, setPhotoTransactions] = useState<SalesTransaction[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filterError, setFilterError] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([
      getDeities(),
      getNityaSevas(),
      getShashwathaSevas(),
      getDonationTypes(),
      miscellaneousReceiptItemsApi.list(),
      getCoupons(false),
      getNityaSevaBookingsForReport(),
      getShashwathaSevaBookingsForReport(),
      getDonationBookings(),
      getMiscellaneousReceipts(),
      getCouponTransactions(),
      getHallBookings(),
      getSalesTransactions(),
    ])
      .then(([
        loadedDeities,
        loadedNityaSevas,
        loadedShashwathaSevas,
        loadedDonationTypes,
        loadedMiscellaneousItems,
        loadedCoupons,
        nityaBookings,
        shashwathaBookings,
        donationBookings,
        miscellaneousReceipts,
        couponTransactions,
        hallBookings,
        photoTransactions,
      ]) => {
        if (!active) return

        const completeRows: CompleteRow[] = []
        nityaBookings.forEach((booking) => {
          const firstItem = booking.items[0]
          completeRows.push({
            id: booking.id,
            category: 'nitya',
            receiptNumber: booking.receiptNumber,
            createdAt: booking.createdAt,
            devoteeName: fullName(booking.sevedar),
            mobile: booking.sevedar.primaryMobile || '—',
            sevaName: booking.items.map((item) => `${item.sevaName}${item.quantity > 1 ? ` x${item.quantity}` : ''}`).join(', '),
            quantity: booking.items.reduce((sum, item) => sum + item.quantity, 0),
            receiptAmount: booking.totalAmountRupees,
            mode: booking.payment.mode,
            bankName: booking.payment.bankName ?? '',
            status: (booking as typeof booking & { status?: 'ACTIVE' | 'CANCELLED' }).status === 'CANCELLED'
              ? 'CANCELLED'
              : booking.payment.status,
            cancellationReason: (booking as typeof booking & { cancellationReason?: string }).cancellationReason,
            cancelledAt: (booking as typeof booking & { cancelledAt?: string }).cancelledAt,
            deityId: firstItem?.deityId ?? '',
            deityName: firstItem?.deityName ?? '',
            sevaKey: firstItem ? `nitya:${firstItem.nityaSevaId}` : 'all',
            payment: paymentTotals(booking.payment.mode, booking.payment.amountReceivedRupees),
            summaryItems: booking.items.map((item) => ({
              deityId: item.deityId,
              deityName: item.deityName,
              sevaName: item.sevaName,
              quantity: item.quantity,
              amount: item.totalAmountRupees,
              sevaKey: `nitya:${item.nityaSevaId}`,
              tokenPrefix: item.tokenPrefix,
              tokenNumber: item.tokenNumber,
            })),
          })
        })

        shashwathaBookings.forEach((booking) => {
          const firstItem = booking.items[0]
          completeRows.push({
            id: booking.id,
            category: 'shashwatha',
            receiptNumber: booking.receiptNumber,
            createdAt: booking.createdAt,
            devoteeName: fullName(booking.sevedar),
            mobile: booking.sevedar.primaryMobile || '—',
            sevaName: booking.items.map((item) => `${item.sevaName}${item.quantity > 1 ? ` x${item.quantity}` : ''}`).join(', '),
            quantity: booking.items.reduce((sum, item) => sum + item.quantity, 0),
            receiptAmount: booking.totalAmountRupees,
            mode: booking.payment.mode,
            bankName: booking.payment.bankName ?? '',
            status: (booking as typeof booking & { status?: 'ACTIVE' | 'CANCELLED' }).status === 'CANCELLED'
              ? 'CANCELLED'
              : booking.payment.status,
            cancellationReason: (booking as typeof booking & { cancellationReason?: string }).cancellationReason,
            cancelledAt: (booking as typeof booking & { cancelledAt?: string }).cancelledAt,
            deityId: firstItem?.deityId ?? '',
            deityName: firstItem?.deityName ?? '',
            sevaKey: firstItem ? `shashwatha:${firstItem.shashwathaSevaId}` : 'all',
            payment: paymentTotals(booking.payment.mode, booking.payment.amountReceivedRupees),
            summaryItems: booking.items.map((item) => ({
              deityId: item.deityId,
              deityName: item.deityName,
              sevaName: item.sevaName,
              quantity: item.quantity,
              amount: item.totalAmountRupees,
              sevaKey: `shashwatha:${item.shashwathaSevaId}`,
            })),
          })
        })

        donationBookings.forEach((booking) => {
          const firstItem = booking.items[0]
          completeRows.push({
            id: booking.id,
            category: 'donation',
            receiptNumber: booking.receiptNumber,
            createdAt: booking.createdAt,
            devoteeName: fullName(booking.sevedar),
            mobile: booking.sevedar.primaryMobile || '—',
            sevaName: booking.items.map((item) => `${item.donationType}${item.quantity > 1 ? ` x${item.quantity}` : ''}`).join(', '),
            quantity: booking.items.reduce((sum, item) => sum + item.quantity, 0),
            receiptAmount: booking.totalAmountRupees,
            mode: booking.payment.mode,
            bankName: booking.payment.bankName ?? '',
            status: (booking as typeof booking & { status?: 'ACTIVE' | 'CANCELLED' }).status === 'CANCELLED'
              ? 'CANCELLED'
              : booking.payment.status,
            cancellationReason: (booking as typeof booking & { cancellationReason?: string }).cancellationReason,
            cancelledAt: (booking as typeof booking & { cancelledAt?: string }).cancelledAt,
            deityId: '',
            deityName: '',
            sevaKey: firstItem ? `donation:${firstItem.donationTypeId}` : 'all',
            payment: paymentTotals(booking.payment.mode, booking.payment.amountReceivedRupees),
            summaryItems: booking.items.map((item) => ({
              deityId: '',
              deityName: '',
              sevaName: item.donationType,
              quantity: item.quantity,
              amount: item.totalAmountRupees,
              sevaKey: `donation:${item.donationTypeId}`,
            })),
          })
        })

        miscellaneousReceipts.forEach((receipt) => {
          const firstItem = receipt.items[0]
          completeRows.push({
            id: receipt.id,
            category: 'miscellaneous',
            receiptNumber: receipt.receiptNumber,
            createdAt: receipt.createdAt,
            devoteeName: fullName(receipt.sevedar),
            mobile: receipt.sevedar.primaryMobile || '—',
            sevaName: receipt.items.map((item) => item.itemName).join(', '),
            quantity: 1,
            receiptAmount: receipt.totalAmountRupees,
            mode: receipt.payment.mode,
            bankName: receipt.payment.bankName ?? '',
            status: (receipt as typeof receipt & { status?: 'ACTIVE' | 'CANCELLED' }).status === 'CANCELLED'
              ? 'CANCELLED'
              : receipt.payment.status,
            cancellationReason: (receipt as typeof receipt & { cancellationReason?: string }).cancellationReason,
            cancelledAt: (receipt as typeof receipt & { cancelledAt?: string }).cancelledAt,
            deityId: '',
            deityName: '',
            sevaKey: firstItem ? `miscellaneous:${firstItem.itemId}` : 'all',
            payment: paymentTotals(receipt.payment.mode, receipt.payment.amountReceivedRupees),
            summaryItems: receipt.items.map((item) => ({
              deityId: '',
              deityName: '',
              sevaName: item.itemName,
              quantity: 1,
              amount: item.amountRupees,
              sevaKey: `miscellaneous:${item.itemId}`,
            })),
          })
        })

        couponTransactions
          .forEach((transaction) => {
            const firstItem = transaction.items[0]
            const firstCoupon = loadedCoupons.find((record) => record.id === firstItem?.couponId)
            completeRows.push({
              id: transaction.id,
              category: 'coupons',
              receiptNumber: transaction.receiptNumber,
              createdAt: transaction.createdAt,
              devoteeName: '—',
              mobile: '—',
              sevaName: transaction.items.map((item) =>
                `${item.couponName} @ ${formatRupees(item.unitPriceRupees)} x${item.quantity}`,
              ).join(', '),
              quantity: transaction.items.reduce((sum, item) => sum + item.quantity, 0),
              receiptAmount: transaction.totalAmountRupees,
              mode: normalizeCouponMode(transaction.paymentMethod),
              bankName: '',
              status: transaction.status,
              cancellationReason: transaction.cancellationReason,
              cancelledAt: transaction.cancelledAt,
              deityId: firstCoupon?.deityId ?? '',
              deityName: firstCoupon?.deityName ?? '',
              sevaKey: firstItem ? `coupons:${firstItem.couponId}` : 'all',
              payment: paymentTotals(normalizeCouponMode(transaction.paymentMethod), transaction.totalAmountRupees),
              summaryItems: transaction.items.map((item) => ({
                deityId: loadedCoupons.find((coupon) => coupon.id === item.couponId)?.deityId ?? '',
                deityName: loadedCoupons.find((coupon) => coupon.id === item.couponId)?.deityName ?? '',
                sevaName: item.couponName,
                quantity: item.quantity,
                amount: item.totalRupees,
                unitPriceRupees: item.unitPriceRupees,
                sevaKey: `coupons:${item.couponId}`,
              })),
            })
          })

        hallBookings.forEach((booking) => {
          const hallNames = [...new Set(booking.lines.map((line) => line.hallName))]
          const floorNames = [...new Set(booking.lines.map((line) => line.floorName))]
          const hallPayment = booking.status === 'CANCELLED'
            ? emptyPayment()
            : paymentTotals(booking.paymentMode, booking.amountPaidRupees)
          hallPayment.total = booking.status === 'CANCELLED' ? 0 : booking.amountPaidRupees
          completeRows.push({
            id: booking.id,
            category: 'hall',
            receiptNumber: booking.receiptNumber,
            createdAt: booking.createdAt,
            devoteeName: `${booking.firstName} ${booking.lastName}`.trim(),
            mobile: booking.mobileNumber,
            sevaName: [
              `Hall: ${hallNames.join(', ')}`,
              `Floor: ${floorNames.join(', ')}`,
              `Event: ${booking.eventName}`,
            ].join(' | '),
            quantity: booking.lines.length,
            receiptAmount: booking.totalAmountRupees,
            mode: booking.paymentMode,
            bankName: booking.bankName ?? '',
            status: booking.status === 'CANCELLED'
              ? 'CANCELLED'
              : `${booking.paymentStatus}${booking.balanceAmountRupees > 0 ? ` | Balance ${formatRupees(booking.balanceAmountRupees)}` : ''}`,
            cancellationReason: booking.cancellationReason,
            cancelledAt: booking.cancelledAt,
            hallDetails: booking.lines.map((line) => ({
              hallName: line.hallName,
              floorName: line.floorName,
              chargeName: line.chargeName,
              baseAmountRupees: line.baseAmountRupees,
              cgstAmountRupees: line.cgstAmountRupees,
              sgstAmountRupees: line.sgstAmountRupees,
              lineTotalRupees: line.lineTotalRupees,
            })),
            hallBookingDate: booking.bookingDate,
            hallEventName: booking.eventName,
            deityId: '',
            deityName: '',
            sevaKey: 'hall',
            payment: hallPayment,
            amountPaid: booking.amountPaidRupees,
            balanceAmount: booking.balanceAmountRupees,
            summaryItems: [],
          })
        })

        photoTransactions.forEach((transaction) => {
          const photoItems = transaction.items.map((item) => ({
            name: item.itemName,
            quantity: item.quantity,
            amount: item.totalRupees,
          }))
          const photoPayment = transaction.status === 'CANCELLED'
            ? emptyPayment()
            : paymentTotals(
                transaction.paymentMethod.toUpperCase(),
                transaction.totalAmountRupees,
              )
          completeRows.push({
            id: transaction.id,
            category: 'photo',
            receiptNumber: transaction.receiptNumber,
            createdAt: transaction.createdAt,
            devoteeName: '—',
            mobile: '—',
            sevaName: photoItems.map((item) =>
              `${item.name} x${item.quantity}`,
            ).join(', '),
            quantity: photoItems.reduce((sum, item) => sum + item.quantity, 0),
            receiptAmount: transaction.totalAmountRupees,
            mode: transaction.paymentMethod.toUpperCase(),
            bankName: transaction.bankName ?? '',
            status: transaction.status,
            deityId: '',
            deityName: '',
            sevaKey: 'photo',
            payment: photoPayment,
            summaryItems: photoItems.map((item) => ({
              deityId: '',
              deityName: '',
              sevaName: item.name,
              quantity: item.quantity,
              amount: item.amount,
              sevaKey: 'photo',
            })),
          })
        })

        setDeities(loadedDeities)
        setNityaSevas(loadedNityaSevas)
        setShashwathaSevas(loadedShashwathaSevas)
        setDonationTypes(loadedDonationTypes)
        setMiscellaneousItems(loadedMiscellaneousItems)
        setCoupons(loadedCoupons)
        setPhotoTransactions(photoTransactions)
        setRows(completeRows)
        setLoading(false)
      })
      .catch((requestError: unknown) => {
        if (!active) return
        setError(requestError instanceof Error ? requestError.message : 'Unable to load complete report.')
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const availableSevas = useMemo(() => {
    const options: Array<{ key: string; name: string }> = []
    nityaSevas
      .filter((seva) => deityId === 'all' || seva.deityId === deityId)
      .forEach((seva) => options.push({ key: `nitya:${seva.id}`, name: seva.sevaName }))
    shashwathaSevas
      .filter((seva) => deityId === 'all' || seva.deityId === deityId)
      .forEach((seva) => options.push({ key: `shashwatha:${seva.id}`, name: seva.sevaName }))
    if (deityId === 'all') {
      donationTypes.forEach((type) => options.push({ key: `donation:${type.id}`, name: type.donationType }))
      miscellaneousItems.forEach((item) => options.push({ key: `miscellaneous:${item.id}`, name: item.name }))
      coupons
        .filter((coupon) => coupon.isActive)
        .forEach((coupon) => options.push({ key: `coupons:${coupon.id}`, name: coupon.nameKn }))
    } else {
      coupons
        .filter((coupon) => coupon.isActive && coupon.deityId === deityId)
        .forEach((coupon) => options.push({ key: `coupons:${coupon.id}`, name: coupon.nameKn }))
    }
    const unique = new Map(options.map((option) => [option.key, option]))
    return [...unique.values()].sort((left, right) => left.name.localeCompare(right.name))
  }, [coupons, deityId, donationTypes, miscellaneousItems, nityaSevas, shashwathaSevas])

  const filteredRows = useMemo(() =>
    rows.filter((row) => {
      const date = templeDateKey(row.createdAt)
      if (!date || date < appliedFilters.fromDate || date > appliedFilters.toDate) return false
      if (appliedFilters.deityId !== 'all' || appliedFilters.sevaKey !== 'all') {
        if (summaryItemsForFilters(row, appliedFilters).length === 0) return false
      }
      return true
    }),
  [appliedFilters, rows])

  const categoryRows = (category: Category) =>
    filteredRows.filter((row) => row.category === category)

  const categoryTotals = (category: Category): PaymentTotals => {
    const result = emptyPayment()
    categoryRows(category).forEach((row) => {
      if (row.status === 'CANCELLED') return
      result.cash += row.payment.cash
      result.cheque += row.payment.cheque
      result.online += row.payment.online
      result.pos += row.payment.pos
      result.upi += row.payment.upi
      result.other += row.payment.other
      result.total += row.payment.total
    })
    return result
  }

  const moduleTotals = useMemo(() => {
    const categories: Category[] = ['nitya', 'shashwatha', 'donation', 'miscellaneous', 'coupons', 'hall', 'photo']
    return categories.map((category) => {
      const totals = emptyPayment()
      filteredRows
        .filter((row) => row.category === category && row.status !== 'CANCELLED')
        .forEach((row) => {
          totals.cash += row.payment.cash
          totals.cheque += row.payment.cheque
          totals.online += row.payment.online
          totals.pos += row.payment.pos
          totals.upi += row.payment.upi
          totals.other += row.payment.other
          totals.total += row.payment.total
        })
      return { category, totals }
    })
  }, [filteredRows])

  const grandTotal = useMemo(() => {
    const result = emptyPayment()
    moduleTotals.forEach(({ totals }) => {
      result.cash += totals.cash
      result.cheque += totals.cheque
      result.online += totals.online
      result.pos += totals.pos
      result.upi += totals.upi
      result.other += totals.other
      result.total += totals.total
    })
    return result
  }, [moduleTotals])

  const summaryRows = useMemo(() => {
    const grouped = new Map<string, SummaryRow>()
    filteredRows.forEach((row) => {
      if (row.status === 'CANCELLED') return
      if (row.category !== 'nitya' && row.category !== 'shashwatha' && row.category !== 'coupons') return
      summaryItemsForFilters(row, appliedFilters).forEach((item) => {
        const key = `${item.deityName || '—'}|${item.sevaName}`
        const existing = grouped.get(key) ?? {
          key,
          deity: item.deityName || '—',
          sevaName: item.sevaName,
          quantity: 0,
          sevaAmount: 0,
          bhatCommission: 0,
        }
        existing.quantity += item.quantity
        existing.sevaAmount += item.amount
        if (row.category === 'nitya') {
          const master = nityaSevas.find((seva) => seva.id === item.sevaKey.slice('nitya:'.length))
          existing.bhatCommission += item.quantity * (master?.bhatSevaPayment ?? 0)
        } else if (row.category === 'shashwatha') {
          const master = shashwathaSevas.find((seva) => seva.id === item.sevaKey.slice('shashwatha:'.length))
          existing.bhatCommission += item.quantity * (master?.bhatSevaPayment ?? 0)
        } else {
          const master = coupons.find((coupon) => coupon.id === item.sevaKey.slice('coupons:'.length))
          existing.bhatCommission += item.quantity * (master?.bhatSevaPaymentRupees ?? 0)
        }
        grouped.set(key, existing)
      })
    })
    return [...grouped.values()].sort((left, right) =>
      `${left.deity}-${left.sevaName}`.localeCompare(`${right.deity}-${right.sevaName}`),
    )
  }, [appliedFilters, coupons, filteredRows, nityaSevas, shashwathaSevas])

  const summaryGrandTotal = useMemo(() => ({
    quantity: summaryRows.reduce((sum, row) => sum + row.quantity, 0),
    sevaAmount: summaryRows.reduce((sum, row) => sum + row.sevaAmount, 0),
    bhatCommission: summaryRows.reduce((sum, row) => sum + row.bhatCommission, 0),
  }), [summaryRows])

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!fromDate || !toDate) {
      setFilterError('Select both dates to generate the report.')
      return
    }
    if (toDate < fromDate) {
      setFilterError('To Date cannot be earlier than From Date.')
      return
    }
    setFilterError('')
    setAppliedFilters({ fromDate, toDate, deityId, sevaKey })
  }

  function clearFilters() {
    setFromDate(today)
    setToDate(today)
    setDeityId('all')
    setSevaKey('all')
    setFilterError('')
    setAppliedFilters({ fromDate: today, toDate: today, deityId: 'all', sevaKey: 'all' })
  }

  function modeDetail(row: CompleteRow): string {
    if (!row.bankName) return '—'
    return row.bankName
  }

  function exportExcel() {
    const xmlEscape = (value: unknown) =>
      String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')

    const worksheet = (name: string, headings: string[], dataRows: unknown[][]) => `
      <Worksheet ss:Name="${xmlEscape(name)}">
        <Table>
          <Row>${headings.map((heading) => `<Cell><Data ss:Type="String">${xmlEscape(heading)}</Data></Cell>`).join('')}</Row>
          ${dataRows.map((row) => {
            const cancelled = row.includes('CANCELLED')
            return `<Row${cancelled ? ' ss:StyleID="Cancelled"' : ''}>${row.map((value) => `<Cell><Data ss:Type="${typeof value === 'number' ? 'Number' : 'String'}">${xmlEscape(value)}</Data></Cell>`).join('')}</Row>`
          }).join('')}
        </Table>
      </Worksheet>`

    const receiptRows = (category: Category) => completeSevaReceiptRows(
      category,
      categoryRows(category),
      formatRupees,
      formatDateTime,
      modeDetail,
    )

    const modules: unknown[][] = [
      ['Module', 'Cash', 'Cheque', 'Online', 'POS', 'UPI', 'Other', 'Total'],
      ...(['nitya', 'shashwatha', 'donation', 'miscellaneous', 'coupons', 'hall', 'photo'] as Category[])
        .map((category) => [categoryLabels[category], categoryTotals(category).cash,
          categoryTotals(category).cheque, categoryTotals(category).online,
          categoryTotals(category).pos, categoryTotals(category).upi, categoryTotals(category).other,
          categoryTotals(category).total]),
    ]

    const detailedSummary = new Map<string, {
      date: string
      name: string
      quantity: number
      amount: number
      payment: PaymentTotals
      commission: number
      status: 'ACTIVE' | 'CANCELLED'
      cancellationReason: string
      cancelledAt: string
    }>()

    filteredRows.forEach((row) => {
      if (row.status === 'CANCELLED') return
      const receiptDate = formatDate(row.createdAt)
      if (row.category === 'hall') {
        const hallLines = row.hallDetails ?? []
        if (hallLines.length === 0) {
          const key = `${receiptDate}|Hall Booking|${row.status}`
          const existing = detailedSummary.get(key) ?? {
            date: receiptDate,
            name: 'Hall Booking',
            quantity: 0,
            amount: 0,
            payment: emptyPayment(),
            commission: 0,
            status: row.status === 'CANCELLED' ? 'CANCELLED' : 'ACTIVE',
            cancellationReason: row.cancellationReason ?? '',
            cancelledAt: row.cancelledAt ?? '',
          }
          existing.quantity += row.status === 'CANCELLED' ? 0 : 1
          existing.amount += row.status === 'CANCELLED' ? 0 : row.receiptAmount
          addPaymentTotals(existing.payment, row.payment)
          detailedSummary.set(key, existing)
        } else {
          const itemPayments = distributePaymentByItems(
            row.payment,
            hallLines.map((line) => ({ amount: line.lineTotalRupees })),
          )
          hallLines.forEach((line, index) => {
            const key = `${receiptDate}|${line.hallName} - ${line.chargeName}|${row.status}`
            const existing = detailedSummary.get(key) ?? {
              date: receiptDate,
              name: `${line.hallName} - ${line.chargeName}`,
              quantity: 0,
              amount: 0,
              payment: emptyPayment(),
              commission: 0,
              status: row.status === 'CANCELLED' ? 'CANCELLED' : 'ACTIVE',
              cancellationReason: row.cancellationReason ?? '',
              cancelledAt: row.cancelledAt ?? '',
            }
            existing.quantity += row.status === 'CANCELLED' ? 0 : 1
            existing.amount += row.status === 'CANCELLED' ? 0 : line.lineTotalRupees
            addPaymentTotals(existing.payment, itemPayments[index])
            detailedSummary.set(key, existing)
          })
        }
        return
      }

      const selectedItems = new Set(summaryItemsForFilters(row, appliedFilters))
      const itemPayments = distributePaymentByItems(row.payment, row.summaryItems)
      row.summaryItems.forEach((item, index) => {
        if (!selectedItems.has(item)) return
        const nityaMaster = row.category === 'nitya'
          ? nityaSevas.find((seva) => seva.id === item.sevaKey.slice('nitya:'.length))
          : undefined
        const summaryName = nityaMaster?.isAmountEditable &&
          item.sevaName.trim() === 'ಅನ್ನದಾನ ಸೇವೆ'
          ? 'ಅನ್ನದಾನ ಕಾಣಿಕೆ'
          : item.sevaName
        const key = `${receiptDate}|${summaryName}|${row.status}`
        const existing = detailedSummary.get(key) ?? {
          date: receiptDate,
          name: summaryName,
          quantity: 0,
          amount: 0,
          payment: emptyPayment(),
          commission: 0,
          status: row.status === 'CANCELLED' ? 'CANCELLED' : 'ACTIVE',
          cancellationReason: row.cancellationReason ?? '',
          cancelledAt: row.cancelledAt ?? '',
        }
        if (row.status !== 'CANCELLED') {
          existing.quantity += item.quantity
          existing.amount += item.amount
          addPaymentTotals(existing.payment, itemPayments[index])
          if (row.category === 'nitya') {
            existing.commission += item.quantity * (nityaMaster?.bhatSevaPayment ?? 0)
          } else if (row.category === 'shashwatha') {
            const master = shashwathaSevas.find((seva) => seva.id === item.sevaKey.slice('shashwatha:'.length))
            existing.commission += item.quantity * (master?.bhatSevaPayment ?? 0)
          } else if (row.category === 'coupons') {
            const master = coupons.find((coupon) => coupon.id === item.sevaKey.slice('coupons:'.length))
            existing.commission += item.quantity * (master?.bhatSevaPaymentRupees ?? 0)
          }
        } else {
          existing.cancellationReason =
            existing.cancellationReason || row.cancellationReason || 'Cancelled'
          existing.cancelledAt = existing.cancelledAt || row.cancelledAt || ''
        }
        detailedSummary.set(key, existing)
      })
    })

    const detailedSummaryRows = [...detailedSummary.values()].sort((left, right) =>
      `${left.date}-${left.name}-${left.status}`.localeCompare(`${right.date}-${right.name}-${right.status}`),
    )

    const hallHeadings = [
      'Receipt Number',
      'Receipt Generation Date',
      'Booking Date',
      'Event Name',
      'Customer Name',
      'Mobile Number',
      'Hall Name',
      'Floor',
      'Charge Name',
      'Rent Amount',
      'CGST',
      'SGST',
      'Grand Total',
      'Payment Type',
      'Amount Received',
      'Balance Amount',
      'Status',
      'Cancellation Reason',
      'Cancellation Date',
    ]
    const hallRows: unknown[][] = []
    categoryRows('hall').forEach((row) => {
      const details = row.hallDetails ?? []
      if (details.length === 0) {
        hallRows.push([
          row.receiptNumber,
          formatDateTime(row.createdAt),
          row.hallBookingDate ? formatDate(row.hallBookingDate) : '',
          row.hallEventName ?? '',
          row.devoteeName,
          row.mobile,
          '',
          '',
          '',
          row.status === 'CANCELLED' ? 0 : row.receiptAmount,
          0,
          0,
          row.status === 'CANCELLED' ? 0 : row.receiptAmount,
          row.mode,
          row.status === 'CANCELLED' ? 0 : row.amountPaid ?? 0,
          row.status === 'CANCELLED' ? 0 : row.balanceAmount ?? 0,
          row.status,
          row.cancellationReason ?? '',
          row.cancelledAt ? formatDateTime(row.cancelledAt) : '',
        ])
        return
      }
      details.forEach((detail, detailIndex) => {
        hallRows.push([
          row.receiptNumber,
          formatDateTime(row.createdAt),
          row.hallBookingDate ? formatDate(row.hallBookingDate) : '',
          row.hallEventName ?? '',
          row.devoteeName,
          row.mobile,
          detail.hallName,
          detail.floorName,
          detail.chargeName,
          row.status === 'CANCELLED' ? 0 : detail.baseAmountRupees,
          row.status === 'CANCELLED' ? 0 : detail.cgstAmountRupees,
          row.status === 'CANCELLED' ? 0 : detail.sgstAmountRupees,
          row.status === 'CANCELLED' ? 0 : detail.lineTotalRupees,
          row.mode,
          row.status === 'CANCELLED' ? 0 : detailIndex === 0 ? row.amountPaid ?? 0 : 0,
          row.status === 'CANCELLED' ? 0 : detailIndex === 0 ? row.balanceAmount ?? 0 : 0,
          row.status,
          row.cancellationReason ?? '',
          row.cancelledAt ? formatDateTime(row.cancelledAt) : '',
        ])
      })
    })

    const photoHeadings = [
      'Receipt Number',
      'Receipt Date',
      'Customer / Devotee Name',
      'Mobile Number',
      'Photo Item / Photo Name',
      'Quantity',
      'Rate',
      'Total Amount',
      'Payment Mode',
      'Transaction Status',
      'Cancellation Reason',
      'Cancellation Date',
    ]
    const photoRows: unknown[][] = []
    photoTransactions.forEach((transaction) => {
      const date = templeDateKey(transaction.createdAt)
      if (
        !date ||
        date < appliedFilters.fromDate ||
        date > appliedFilters.toDate
      ) return
      transaction.items.forEach((item) => {
        const cancelled = transaction.status === 'CANCELLED'
        photoRows.push([
          transaction.receiptNumber,
          formatDateTime(transaction.createdAt),
          '—',
          '—',
          item.itemName,
          cancelled ? 0 : item.quantity,
          item.unitPriceRupees,
          cancelled ? 0 : item.totalRupees,
          transaction.paymentMethod.toUpperCase(),
          cancelled ? 'CANCELLED' : 'ACTIVE',
          transaction.cancellationReason ?? '',
          transaction.cancelledAt ? formatDateTime(transaction.cancelledAt) : '',
        ])
      })
    })

    const detailedSummaryTotals = detailedSummaryRows
      .filter((row) => row.status !== 'CANCELLED')
      .reduce((total, row) => {
        total.quantity += row.quantity
        total.amount += row.amount
        total.commission += row.commission
        addPaymentTotals(total.payment, row.payment)
        return total
      }, { quantity: 0, amount: 0, commission: 0, payment: emptyPayment() })

    const mergedWorksheet = `
      <Worksheet ss:Name="SEVA SUMMARY &amp; TOTAL INCOME">
        <Table ss:ExpandedColumnCount="12" ss:ExpandedRowCount="${detailedSummaryRows.length + modules.length + 7}">
          ${[85, 180, 60, 90, 90, 90, 90, 90, 90, 90, 100, 90]
            .map((width) => `<Column ss:Width="${width}"/>`).join('')}
          <Row>${'<Cell ss:MergeAcross="11" ss:StyleID="Title"><Data ss:Type="String">SEVA SUMMARY &amp; TOTAL INCOME</Data></Cell>'}</Row>
          <Row>${'<Cell ss:MergeAcross="11" ss:StyleID="Section"><Data ss:Type="String">DETAILED SEVA SUMMARY</Data></Cell>'}</Row>
          <Row>
            ${[
              'Date', 'Seva / Item Name', 'Quantity', 'Seva Amount (₹)',
              'Cash Received (₹)', 'Cheque Received (₹)', 'Online Received (₹)',
              'POS Received (₹)', 'UPI Received (₹)', 'Other Received (₹)',
              'Total Received (₹)', 'Commission (₹)',
            ]
             .map((heading) => `<Cell ss:StyleID="Header"><Data ss:Type="String">${xmlEscape(heading)}</Data></Cell>`).join('')}
          </Row>
          ${detailedSummaryRows.map((row) =>
            `<Row>
              <Cell ss:StyleID="Date"><Data ss:Type="String">${xmlEscape(row.date)}</Data></Cell>
              <Cell><Data ss:Type="String">${xmlEscape(row.name)}</Data></Cell>
              <Cell ss:StyleID="Quantity"><Data ss:Type="Number">${row.quantity}</Data></Cell>
              <Cell ss:StyleID="Currency"><Data ss:Type="Number">${row.amount}</Data></Cell>
              ${[row.payment.cash, row.payment.cheque, row.payment.online, row.payment.pos,
                row.payment.upi, row.payment.other, row.payment.total]
                .map((amount) => `<Cell ss:StyleID="Currency"><Data ss:Type="Number">${amount}</Data></Cell>`).join('')}
              <Cell ss:StyleID="Currency"><Data ss:Type="Number">${row.commission}</Data></Cell>
            </Row>`
          ).join('')}
          <Row>
            <Cell ss:MergeAcross="1" ss:StyleID="GrandTotal"><Data ss:Type="String">TOTAL SEVA SUMMARY</Data></Cell>
            <Cell ss:StyleID="GrandTotalQuantity"><Data ss:Type="Number">${detailedSummaryTotals.quantity}</Data></Cell>
            <Cell ss:StyleID="GrandTotalCurrency"><Data ss:Type="Number">${detailedSummaryTotals.amount}</Data></Cell>
            ${[
              detailedSummaryTotals.payment.cash,
              detailedSummaryTotals.payment.cheque,
              detailedSummaryTotals.payment.online,
              detailedSummaryTotals.payment.pos,
              detailedSummaryTotals.payment.upi,
              detailedSummaryTotals.payment.other,
              detailedSummaryTotals.payment.total,
            ].map((amount) => `<Cell ss:StyleID="GrandTotalCurrency"><Data ss:Type="Number">${amount}</Data></Cell>`).join('')}
            <Cell ss:StyleID="GrandTotalCurrency"><Data ss:Type="Number">${detailedSummaryTotals.commission}</Data></Cell>
          </Row>
          <Row></Row>
          <Row><Cell ss:MergeAcross="7" ss:StyleID="DarkSection"><Data ss:Type="String">TOTAL INCOME</Data></Cell></Row>
          <Row>
            ${['Module', 'Cash', 'Cheque', 'Online', 'POS', 'UPI', 'Other', 'Total']
              .map((heading) => `<Cell ss:StyleID="Header"><Data ss:Type="String">${xmlEscape(heading)}</Data></Cell>`).join('')}
          </Row>
          ${modules.slice(1).map((row) => {
            const values = row as unknown[]
            return `<Row>
              ${values.map((value, index) => `<Cell${index > 0 ? ' ss:StyleID="Currency"' : ''}><Data ss:Type="${typeof value === 'number' ? 'Number' : 'String'}">${xmlEscape(value)}</Data></Cell>`).join('')}
            </Row>`
          }).join('')}
          <Row>
            <Cell ss:StyleID="GrandTotal"><Data ss:Type="String">GRAND TOTAL</Data></Cell>
            ${[grandTotal.cash, grandTotal.cheque, grandTotal.online, grandTotal.pos, grandTotal.upi, grandTotal.other, grandTotal.total]
              .map((value) => `<Cell ss:StyleID="GrandTotalCurrency"><Data ss:Type="Number">${value}</Data></Cell>`).join('')}
          </Row>
        </Table>
        <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">
          <FreezePanes/><FrozenNoSplit/><SplitHorizontal>3</SplitHorizontal><TopRowBottomPane>3</TopRowBottomPane>
        </WorksheetOptions>
      </Worksheet>`

    const xml = `<?xml version="1.0"?>
      <?mso-application progid="Excel.Sheet"?>
      <Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
        xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
        <Styles>
          <Style ss:ID="Default" ss:Name="Normal">
            <Alignment ss:Vertical="Center"/>
            <Borders>
              <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D8CBBB"/>
              <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D8CBBB"/>
              <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D8CBBB"/>
              <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D8CBBB"/>
            </Borders>
            <Font ss:FontName="Calibri" ss:Size="10"/>
          </Style>
          <Style ss:ID="Title"><Alignment ss:Horizontal="Center"/><Font ss:Bold="1" ss:Size="16" ss:Color="#FFFFFF"/><Interior ss:Color="#9F5036" ss:Pattern="Solid"/><Borders>
            <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D8CBBB"/>
            <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D8CBBB"/>
            <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D8CBBB"/>
            <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D8CBBB"/>
          </Borders></Style>
          <Style ss:ID="Section"><Alignment ss:Horizontal="Left"/><Font ss:Bold="1" ss:Size="12" ss:Color="#593C2D"/><Interior ss:Color="#F1E4D7" ss:Pattern="Solid"/></Style>
          <Style ss:ID="DarkSection"><Alignment ss:Horizontal="Left"/><Font ss:Bold="1" ss:Size="12" ss:Color="#FFFFFF"/><Interior ss:Color="#705F52" ss:Pattern="Solid"/></Style>
          <Style ss:ID="Header"><Alignment ss:Horizontal="Center" ss:WrapText="1"/><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#705F52" ss:Pattern="Solid"/><Borders>
            <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D8CBBB"/>
            <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D8CBBB"/>
            <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D8CBBB"/>
            <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D8CBBB"/>
          </Borders></Style>
          <Style ss:ID="Currency" ss:Parent="Default"><NumberFormat ss:Format="₹#,##0.00"/><Alignment ss:Horizontal="Right"/></Style>
          <Style ss:ID="Quantity" ss:Parent="Default"><Alignment ss:Horizontal="Center"/></Style>
          <Style ss:ID="Date" ss:Parent="Default"><NumberFormat ss:Format="DD-MM-YYYY"/></Style>
          <Style ss:ID="GrandTotal"><Alignment ss:Vertical="Center"/><Font ss:Bold="1" ss:Color="#593C2D"/><Interior ss:Color="#F1E4D7" ss:Pattern="Solid"/><Borders>
            <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#A98F78"/>
            <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#A98F78"/>
            <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#A98F78"/>
            <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#A98F78"/>
          </Borders></Style>
          <Style ss:ID="GrandTotalQuantity" ss:Parent="GrandTotal"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>
          <Style ss:ID="GrandTotalCurrency" ss:Parent="GrandTotal"><NumberFormat ss:Format="₹#,##0.00"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/></Style>
          <Style ss:ID="Cancelled"><Font ss:Color="#A33228" ss:StrikeThrough="1"/><Interior ss:Color="#FFF1F0" ss:Pattern="Solid"/></Style>
        </Styles>
        ${worksheet('Nitya Seva', completeSevaReceiptHeadings('nitya'), receiptRows('nitya'))}
        ${worksheet('Shashwatha Seva', receiptHeadings, receiptRows('shashwatha'))}
        ${worksheet('Donation', receiptHeadings, receiptRows('donation'))}
        ${worksheet('Miscellaneous', receiptHeadings, receiptRows('miscellaneous'))}
        ${worksheet('Coupons', ['Receipt Number', 'Coupon Name and Rate', 'Quantity', 'Receipt Amount', 'Cash', 'Cheque', 'Cheque Details', 'Online', 'Transaction Details', 'UPI', 'POS', 'Other', 'Created At', 'Status', 'Cancellation Reason', 'Cancellation Date'],
          receiptRows('coupons').map((row) => [row[0], row[4], row[5], row[6], row[7], row[8], row[9], row[10], row[11], row[12], row[13], row[14], row[1], row[15], row[16], row[17]]))}
        ${worksheet('Hall Booking', hallHeadings, hallRows)}
        ${worksheet('PHOTO SALES', photoHeadings, photoRows)}
        ${mergedWorksheet}
      </Workbook>`

    const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `complete-seva-report-${appliedFilters.fromDate}-to-${appliedFilters.toDate}.xls`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  function renderSection(category: Category) {
    const rowsForCategory = categoryRows(category)
    const totals = categoryTotals(category)
    return (
      <section className="complete-seva-section" key={category}>
        <div className="complete-seva-section-heading">
          <h2>{categoryLabels[category]}</h2>
          <span>{rowsForCategory.length} receipts</span>
        </div>
        <div className="complete-seva-table-wrap">
          <table className="complete-seva-table">
            <thead>
              <tr>
                <th>Receipt No.</th>
                <th>Receipt Date</th>
                <th>Devotee Name</th>
                <th>Mobile</th>
                {category === 'coupons'
                  ? <><th>Coupon Name / Rate</th><th>Qty</th></>
                  : <><th>{category === 'miscellaneous' ? 'Description' : 'Seva Name'}</th><th>Qty</th></>}
                <th>Receipt Amount</th>
                <th>Cash</th>
                <th>Cheque</th>
                <th>Cheque Details</th>
                <th>Online</th>
                <th>Transaction Details</th>
                <th>UPI</th>
                <th>POS</th>
                <th>Other</th>
                <th>Status</th>
                {category === 'nitya' && <><th>Rashi</th><th>Gothra</th><th>Nakshatra</th></>}
              </tr>
            </thead>
            <tbody>
              {rowsForCategory.length === 0 ? (
                <tr><td colSpan={category === 'nitya' ? 19 : 16} className="complete-seva-empty">No transactions found.</td></tr>
              ) : rowsForCategory.map((row) => (
                <tr key={row.id} className={row.status === 'CANCELLED' ? 'receipt-row-cancelled' : undefined}>
                  <td>{row.receiptNumber}</td>
                  <td>{formatDateTime(row.createdAt)}</td>
                  <td>{row.devoteeName}</td>
                  <td>{row.mobile}</td>
                  <td>{row.sevaName}</td>
                  <td>{row.quantity}</td>
                  <td>{formatRupees(row.receiptAmount)}</td>
                  <td>{formatRupees(row.payment.cash)}</td>
                  <td>{formatRupees(row.payment.cheque)}</td>
                  <td>{row.mode === 'CHEQUE' ? modeDetail(row) : '—'}</td>
                  <td>{formatRupees(row.payment.online)}</td>
                  <td>{row.mode === 'ONLINE' || row.mode === 'POS' ? modeDetail(row) : '—'}</td>
                  <td>{formatRupees(row.payment.upi)}</td>
                  <td>{formatRupees(row.payment.pos)}</td>
                  <td>{formatRupees(row.payment.other)}</td>
                  <td>{row.status}</td>
                  {category === 'nitya' && <><td>—</td><td>—</td><td>—</td></>}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={6}>Section Total</td>
                <td>{formatRupees(totals.total)}</td>
                <td>{formatRupees(totals.cash)}</td>
                <td>{formatRupees(totals.cheque)}</td>
                <td />
                <td>{formatRupees(totals.online)}</td>
                <td />
                <td>{formatRupees(totals.upi)}</td>
                <td>{formatRupees(totals.pos)}</td>
                <td>{formatRupees(totals.other)}</td>
                <td />
                {category === 'nitya' && <><td /><td /><td /></>}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    )
  }

  return (
    <main className="complete-seva-report">
      <div className="complete-seva-heading">
        <div>
          <span className="settings-eyebrow">REPORTS</span>
          <h1>Complete Seva Receipt</h1>
        </div>
      </div>

      <form className="coupon-report-filter-panel" onSubmit={applyFilters}>
        <div className="coupon-report-filter-grid nitya-seva-report-filter-grid">
          <label className="coupon-report-filter">
            <span>From Date <b aria-hidden="true">*</b></span>
            <input type="date" value={fromDate} required onChange={(event) => {
              setFromDate(event.currentTarget.value)
              setFilterError('')
            }} />
          </label>
          <label className="coupon-report-filter">
            <span>To Date <b aria-hidden="true">*</b></span>
            <input type="date" value={toDate} min={fromDate || undefined} required onChange={(event) => {
              setToDate(event.currentTarget.value)
              setFilterError('')
            }} />
          </label>
          <label className="coupon-report-filter">
            <span>Select Deity</span>
            <select value={deityId} disabled={loading} onChange={(event) => {
              setDeityId(event.currentTarget.value)
              setSevaKey('all')
            }}>
              <option value="all">All</option>
              {deities.map((deity) => <option key={deity.id} value={deity.id}>{deity.name}</option>)}
            </select>
          </label>
          <label className="coupon-report-filter">
            <span>Select Seva</span>
            <select value={sevaKey} disabled={loading} onChange={(event) => setSevaKey(event.currentTarget.value)}>
              <option value="all">All</option>
              {availableSevas.map((seva) => <option key={seva.key} value={seva.key}>{seva.name}</option>)}
            </select>
          </label>
        </div>
        {filterError && <p className="coupon-report-error" role="alert">{filterError}</p>}
        <div className="coupon-report-filter-actions">
          <button className="settings-primary-button" type="submit" disabled={loading || !fromDate || !toDate}>
            <Search size={15} /> Search
          </button>
          <button className="secondary-button" type="button" onClick={clearFilters}>
            <RotateCcw size={14} /> Clear
          </button>
          <button className="secondary-button" type="button" onClick={() => window.print()}>
            <Printer size={15} /> Print
          </button>
          <button className="settings-primary-button" type="button" onClick={exportExcel} disabled={loading}>
            <Download size={15} /> Excel
          </button>
        </div>
      </form>

      {error ? <p className="coupon-report-error" role="alert">{error}</p> : null}

      {renderSection('nitya')}
      {renderSection('shashwatha')}
      {renderSection('donation')}
      {renderSection('miscellaneous')}
      {renderSection('coupons')}
      {renderSection('hall')}
      {renderSection('photo')}

      <section className="complete-seva-section">
        <div className="complete-seva-section-heading">
          <h2>Total Income Summary</h2>
        </div>
        <div className="complete-seva-table-wrap">
          <table className="complete-seva-summary-table">
            <thead><tr><th>Module</th><th>Cash</th><th>Cheque</th><th>Online</th><th>POS</th><th>UPI</th><th>Other</th><th>Total</th></tr></thead>
            <tbody>
              {moduleTotals.map(({ category, totals }) => (
                <tr key={category}>
                  <td>{categoryLabels[category]}</td>
                  <td>{formatRupees(totals.cash)}</td>
                  <td>{formatRupees(totals.cheque)}</td>
                  <td>{formatRupees(totals.online)}</td>
                  <td>{formatRupees(totals.pos)}</td>
                  <td>{formatRupees(totals.upi)}</td>
                  <td>{formatRupees(totals.other)}</td>
                  <td>{formatRupees(totals.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td>GRAND TOTAL</td><td>{formatRupees(grandTotal.cash)}</td><td>{formatRupees(grandTotal.cheque)}</td><td>{formatRupees(grandTotal.online)}</td><td>{formatRupees(grandTotal.pos)}</td><td>{formatRupees(grandTotal.upi)}</td><td>{formatRupees(grandTotal.other)}</td><td>{formatRupees(grandTotal.total)}</td></tr></tfoot>
          </table>
        </div>
      </section>

      <section className="complete-seva-section">
        <div className="complete-seva-section-heading">
          <h2>Seva Summary and Bhat Commission</h2>
        </div>
        <div className="complete-seva-table-wrap">
          <table className="complete-seva-summary-table">
            <thead><tr><th>Deity</th><th>Seva Name</th><th>Quantity</th><th>Seva Amount</th><th>Bhat Commission</th></tr></thead>
            <tbody>
              {summaryRows.length === 0 ? (
                <tr><td colSpan={5} className="complete-seva-empty">No seva summary available.</td></tr>
              ) : summaryRows.map((row) => (
                <tr key={row.key}><td>{row.deity}</td><td>{row.sevaName}</td><td>{row.quantity}</td><td>{formatRupees(row.sevaAmount)}</td><td>{formatRupees(row.bhatCommission)}</td></tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={2}>GRAND TOTAL</td><td>{summaryGrandTotal.quantity}</td><td>{formatRupees(summaryGrandTotal.sevaAmount)}</td><td>{formatRupees(summaryGrandTotal.bhatCommission)}</td></tr></tfoot>
          </table>
        </div>
      </section>
    </main>
  )
}
