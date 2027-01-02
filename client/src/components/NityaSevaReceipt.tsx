import type {
  NityaSevaBooking,
  NityaSevaBookingItem,
  StoredNityaSevaPaymentMode,
} from '@/types/nityaSevaBooking'
import CashReceiverSignature from '@/components/CashReceiverSignature'
import type {
  ShashwathaSevaBooking,
  ShashwathaSevaBookingItem,
} from '@/types/shashwathaSevaBooking'
import { amountInEnglishWords } from '@/utils/currency'

const paymentModeNames: Record<StoredNityaSevaPaymentMode, string> = {
  CASH: 'Cash',
  CHEQUE: 'Cheque',
  UPI: 'UPI',
  ONLINE: 'Online',
  POS: 'POS',
  ADVANCE_BOOKING: 'Advance Booking',
  PARTIAL_PAYMENT: 'Partial Payment',
}

function formatAmount(amount: number): string {
  return amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value)).replace(/\//g, '-')
}

function formatEveryYearDate(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  const monthDay = new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(date).replace(/\//g, '-')
  return `${monthDay} every year`
}

function formatDateTime(value: string): { date: string; time: string } {
  const date = formatDate(value)
  const time = new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value))
  return { date, time }
}

function paidAmountLabel(mode: StoredNityaSevaPaymentMode): string {
  if (mode === 'CASH') return 'Cash Amount'
  if (mode === 'UPI') return 'UPI Amount'
  if (mode === 'ONLINE') return 'Online Amount'
  return 'Amount Paid'
}

function tokenLabel(item: NityaSevaBookingItem | ShashwathaSevaBookingItem): string {
  if ('nityaSevaId' in item && item.tokenNumber !== undefined) {
    return item.tokenPrefix ? `${item.tokenPrefix}-${item.tokenNumber}` : String(item.tokenNumber)
  }
  return item.tokenPrefix || '—'
}

export default function NityaSevaReceipt({
  booking,
  title = 'Nitya Seva Receipt',
}: {
  booking: NityaSevaBooking | ShashwathaSevaBooking
  title?: string
}) {
  const { date, time } = formatDateTime(booking.createdAt)
  const isNityaBooking = booking.items.some((item) => 'nityaSevaId' in item)

  return (
    <article
      className={
        isNityaBooking
          ? 'nitya-receipt-paper'
          : 'nitya-receipt-paper shashwatha-receipt-paper'
      }
    >
      <header className="nitya-receipt-header">
        <h2>{title}</h2>
        {(booking as NityaSevaBooking | ShashwathaSevaBooking & { status?: string }).status === 'CANCELLED' && (
          <strong className="receipt-status-cancelled">CANCELLED</strong>
        )}
      </header>

      <section className="nitya-receipt-info">
        <div className="nitya-receipt-info-left">
          <p>
            <span>Receipt No :</span> <strong>{booking.receiptNumber}</strong>
          </p>
          <p>
            Received with thanks from Shri/Smt/Ms{' '}
            <strong className="nitya-receipt-sevedar-name">{`${booking.sevedar.firstName} ${booking.sevedar.lastName}`.trim()}</strong>.
          </p>
          <p>
            <span>Address :</span> <strong>{booking.sevedar.address || '—'}</strong>
          </p>
        </div>
        <div className="nitya-receipt-info-right">
          <p>
            <span>Date :</span> <strong>{date} {time}</strong>
          </p>
          <p>
            <span>Mob :</span> <strong>{booking.sevedar.primaryMobile}</strong>
          </p>
        </div>
      </section>

      <table className="nitya-receipt-table">
        <colgroup>
          <col className="nitya-receipt-col-serial" />
          <col className="nitya-receipt-col-deity" />
          <col className="nitya-receipt-col-title" />
          <col className="nitya-receipt-col-token" />
          <col className="nitya-receipt-col-rate" />
          <col className="nitya-receipt-col-quantity" />
          <col className="nitya-receipt-col-date" />
          <col className="nitya-receipt-col-total" />
        </colgroup>
        <thead>
          <tr>
            <th>Sr.No.</th>
            <th>Deity</th>
            <th>Title</th>
            <th>{isNityaBooking ? 'Token No.' : 'Token'}</th>
            <th>Rate</th>
            <th>Qty</th>
            <th>{isNityaBooking ? 'Seva Date (once)' : 'Seva Date (every year)'}</th>
            <th>Total (Rs.)</th>
          </tr>
        </thead>
        <tbody>
          {booking.items.map((item, index) => (
            <tr key={item.id}>
              <td>{index + 1}</td>
              <td dir="auto">{item.deityName}</td>
              <td className="nitya-receipt-seva-name" dir="auto">{item.sevaName}</td>
              <td>{tokenLabel(item)}</td>
              <td>{formatAmount(item.unitAmountRupees)}</td>
              <td>{item.quantity}</td>
              <td>{isNityaBooking ? formatDate(item.performanceDate) : formatEveryYearDate(item.performanceDate)}</td>
              <td>{formatAmount(item.totalAmountRupees)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={7}>Total (Rs.)</th>
            <th>{formatAmount(booking.totalAmountRupees)}</th>
          </tr>
        </tfoot>
      </table>

      <section className="nitya-receipt-payment">
        <p><strong>Payment By :</strong> {paymentModeNames[booking.payment.mode]}</p>
        <p>
          <strong>{paidAmountLabel(booking.payment.mode)} :</strong>{' '}
          {formatAmount(booking.payment.amountReceivedRupees)}
        </p>
        <p>
          <strong>Amount in words :</strong>{' '}
          {amountInEnglishWords(booking.payment.amountReceivedRupees)}
        </p>
      </section>

      <CashReceiverSignature />
    </article>
  )
}
