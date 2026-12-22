import CashReceiverSignature from '@/components/CashReceiverSignature'
import type { HallBooking } from '@/types/hallBooking'
import { amountInEnglishWords } from '@/utils/currency'

const paymentModeNames: Record<HallBooking['paymentMode'], string> = {
  CASH: 'Cash',
  CHEQUE: 'Cheque',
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
  const date = new Date(`${value.slice(0, 10)}T00:00:00+05:30`)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(date).replace(/\//g, '-')
}

export default function HallBookingReceipt({ booking }: { booking: HallBooking }) {
  return (
    <article className="nitya-receipt-paper hall-seva-receipt-paper">
      <header className="nitya-receipt-header">
        <h2>Hall Booking Receipt</h2>
        {(booking.status === 'CANCELLED') && <strong className="receipt-status-cancelled">CANCELLED</strong>}
      </header>

      <section className="nitya-receipt-info">
        <div className="nitya-receipt-info-left">
          <p>
            <span>Receipt No :</span> <strong>{booking.receiptNumber}</strong>
          </p>
          <p>
            Received with thanks from Shri/Smt/Ms{' '}
            <strong className="nitya-receipt-sevedar-name">{`${booking.firstName} ${booking.lastName}`.trim()}</strong>.
          </p>
          <p>
            <span>Event :</span> <strong>{booking.eventName}</strong>
          </p>
          <p>
            <span>Address :</span>{' '}
            <strong>
              {[
                booking.address,
                booking.city,
                booking.pincode,
              ].filter(Boolean).join(', ') || '—'}
            </strong>
          </p>
        </div>
        <div className="nitya-receipt-info-right">
          <p>
            <span>Booking Date :</span> <strong>{formatDate(booking.bookingDate)}</strong>
          </p>
          <p>
            <span>Mob :</span> <strong>{booking.mobileNumber}</strong>
          </p>
        </div>
      </section>

      {booking.comments && (
        <p className="hall-receipt-comments">
          <strong>Comments :</strong> {booking.comments}
        </p>
      )}

      <table className="nitya-receipt-table">
        <colgroup>
          <col style={{ width: '6%' }} />
          <col style={{ width: '18%' }} />
          <col style={{ width: '14%' }} />
          <col style={{ width: '18%' }} />
          <col style={{ width: '11%' }} />
          <col style={{ width: '11%' }} />
          <col style={{ width: '11%' }} />
          <col style={{ width: '11%' }} />
        </colgroup>
        <thead>
          <tr>
            <th>Sr.No.</th>
            <th>Hall</th>
            <th>Floor</th>
            <th>Charge</th>
            <th>Rent (Rs.)</th>
            <th>CGST (Rs.)</th>
            <th>SGST (Rs.)</th>
            <th>Total (Rs.)</th>
          </tr>
        </thead>
        <tbody>
          {booking.lines.map((line, index) => (
            <tr key={`${line.hallId}-${line.chargeId}`}>
              <td>{index + 1}</td>
              <td className="nitya-receipt-seva-name" dir="auto">{line.hallName}</td>
              <td dir="auto">{line.floorName}</td>
              <td className="nitya-receipt-seva-name" dir="auto">{line.chargeName}</td>
              <td>{formatAmount(line.baseAmountRupees)}</td>
              <td>{formatAmount(line.cgstAmountRupees)}</td>
              <td>{formatAmount(line.sgstAmountRupees)}</td>
              <td>{formatAmount(line.lineTotalRupees)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={4}>Hall Rent</th>
            <th>{formatAmount(booking.rentAmountRupees)}</th>
            <th>{formatAmount(booking.cgstAmountRupees)}</th>
            <th>{formatAmount(booking.sgstAmountRupees)}</th>
            <th>{formatAmount(booking.totalAmountRupees)}</th>
          </tr>
          <tr>
            <th colSpan={7}>Grand Total (Rs.)</th>
            <th>{formatAmount(booking.totalAmountRupees)}</th>
          </tr>
        </tfoot>
      </table>

      <section className="nitya-receipt-payment">
        <p><strong>Payment By :</strong> {paymentModeNames[booking.paymentMode]}</p>
        {booking.bankName && (
          <p>
            <strong>Bank :</strong> {booking.bankName}
            {booking.bankAccountNumber ? ` (${booking.bankAccountNumber})` : ''}
          </p>
        )}
        {booking.chequeNumber && (
          <p>
            <strong>Cheque Number :</strong> {booking.chequeNumber}
            {booking.chequeDate ? ` · Cheque Date: ${formatDate(booking.chequeDate)}` : ''}
          </p>
        )}
        {booking.transactionReference && (
          <p><strong>Transaction Reference :</strong> {booking.transactionReference}</p>
        )}
        <p>
          <strong>Amount Paid :</strong>{' '}
          {formatAmount(booking.amountPaidRupees)}
        </p>
        <p>
          <strong>Balance Amount :</strong>{' '}
          {formatAmount(booking.balanceAmountRupees)}
        </p>
        <p>
          <strong>Amount in words :</strong>{' '}
          {amountInEnglishWords(booking.amountPaidRupees)}
        </p>
      </section>

      <CashReceiverSignature includeDesignation />
    </article>
  )
}
