import CashReceiverSignature from '@/components/CashReceiverSignature'
import type { DonationBooking } from '@/types/donationBooking'
import { amountInEnglishWords } from '@/utils/currency'

const paymentModeNames = {
  CASH: 'Cash',
  CHEQUE: 'Cheque',
  ONLINE: 'Online',
  POS: 'POS',
  UPI: 'UPI',
  ADVANCE_BOOKING: 'Advance Booking',
} satisfies Record<DonationBooking['payment']['mode'], string>

function formatAmount(amount: number): string {
  return amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function formatDateTime(value: string): string {
  const parts = { timeZone: 'Asia/Kolkata' } as const
  const date = new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...parts,
  })
    .format(new Date(value))
    .replace(/\//g, '-')
  const time = new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    ...parts,
  }).format(new Date(value))
  return `${date} ${time}`
}

export default function DonationReceipt({ booking }: { booking: DonationBooking }) {
  return (
    <article className="nitya-receipt-paper">
      <header className="nitya-receipt-header">
        <h2>Donation Receipt</h2>
        {booking.status === 'CANCELLED' && (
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
            <span>Date :</span> <strong>{formatDateTime(booking.createdAt)}</strong>
          </p>
          <p>
            <span>Mob :</span> <strong>{booking.sevedar.primaryMobile}</strong>
          </p>
        </div>
      </section>

      <table className="nitya-receipt-table donation-receipt-table">
        <colgroup>
          <col className="donation-receipt-col-serial" />
          <col className="donation-receipt-col-type" />
          <col className="donation-receipt-col-rate" />
        </colgroup>
        <thead>
          <tr>
            <th>Sr.No.</th>
            <th>Donation Type</th>
            <th>Amount (Rs.)</th>
          </tr>
        </thead>
        <tbody>
          {booking.items.map((item, index) => (
            <tr key={item.id}>
              <td>{index + 1}</td>
              <td className="nitya-receipt-seva-name" dir="auto">{item.donationType}</td>
              <td>{formatAmount(item.totalAmountRupees)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={2}>Total Donation Amount (Rs.)</th>
            <th>{formatAmount(booking.totalAmountRupees)}</th>
          </tr>
        </tfoot>
      </table>

      {booking.remarks && (
        <p className="donation-receipt-remarks">
          <strong>Remarks :</strong> {booking.remarks}
        </p>
      )}

      <section className="nitya-receipt-payment">
        <p><strong>Payment By :</strong> {paymentModeNames[booking.payment.mode]}</p>
        {booking.payment.bankName && (
          <p>
            <strong>Bank :</strong> {booking.payment.bankName}
            {booking.payment.bankAccountNumber
              ? ` (${booking.payment.bankAccountNumber})`
              : ''}
          </p>
        )}
        <p>
          <strong>{booking.payment.mode === 'CASH' ? 'Cash Amount' : 'Amount Paid'} :</strong>{' '}
          {formatAmount(booking.payment.amountReceivedRupees)}
        </p>
        <p>
          <strong>Amount in words :</strong>{' '}
          {amountInEnglishWords(booking.payment.amountReceivedRupees)}
        </p>
      </section>

      <CashReceiverSignature includeDesignation />
    </article>
  )
}
