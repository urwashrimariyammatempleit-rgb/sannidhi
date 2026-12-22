import CashReceiverSignature from '@/components/CashReceiverSignature'
import type { MiscellaneousReceipt } from '@/types/miscellaneousReceipt'
import { amountInEnglishWords } from '@/utils/currency'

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

function formatDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00+05:30`)
  if (!Number.isFinite(date.getTime())) return value
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(date).replace(/\//g, '-')
}

export default function MiscellaneousReceiptPaper({
  receipt,
}: {
  receipt: MiscellaneousReceipt
}) {
  const { payment } = receipt
  const paymentModeNames = {
    CASH: 'Cash',
    UPI: 'UPI',
    ONLINE: 'Online',
    CHEQUE: 'Cheque',
  } satisfies Record<typeof payment.mode, string>
  return (
    <article className="nitya-receipt-paper">
      <header className="nitya-receipt-header">
        <h2>Miscellaneous Receipt</h2>
        {receipt.status === 'CANCELLED' && (
          <strong className="receipt-status-cancelled">CANCELLED</strong>
        )}
      </header>

      <section className="nitya-receipt-info">
        <div className="nitya-receipt-info-left">
          <p>
            <span>Receipt No :</span> <strong>{receipt.receiptNumber}</strong>
          </p>
          <p>
            Received with thanks from Shri/Smt/Ms{' '}
            <strong className="nitya-receipt-sevedar-name">{`${receipt.sevedar.firstName} ${receipt.sevedar.lastName}`.trim()}</strong>.
          </p>
          <p>
            <span>Address :</span> <strong>{receipt.sevedar.address || '—'}</strong>
          </p>
        </div>
        <div className="nitya-receipt-info-right">
          <p>
            <span>Date :</span> <strong>{formatDateTime(receipt.createdAt)}</strong>
          </p>
          <p>
            <span>Mob :</span> <strong>{receipt.sevedar.primaryMobile}</strong>
          </p>
        </div>
      </section>

      <table className="nitya-receipt-table">
        <thead>
          <tr>
            <th>Sr.No.</th>
            <th>Receipt Item</th>
            <th>Income Head</th>
            <th>Amount (Rs.)</th>
          </tr>
        </thead>
        <tbody>
          {receipt.items.map((item, index) => (
            <tr key={item.id}>
              <td>{index + 1}</td>
              <td className="nitya-receipt-seva-name" dir="auto">{item.itemName}</td>
              <td dir="auto">{item.incomeHead}</td>
              <td>{formatAmount(item.amountRupees)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={3}>Total Amount (Rs.)</th>
            <th>{formatAmount(receipt.totalAmountRupees)}</th>
          </tr>
        </tfoot>
      </table>

      {receipt.remarks && (
        <p className="donation-receipt-remarks">
          <strong>Remarks :</strong> {receipt.remarks}
        </p>
      )}

      <section className="nitya-receipt-payment">
        <p><strong>Payment By :</strong> {paymentModeNames[payment.mode]}</p>
        {payment.bankName && (
          <p>
            <strong>Bank :</strong> {payment.bankName}
            {payment.bankAccountNumber ? ` (${payment.bankAccountNumber})` : ''}
          </p>
        )}
        <p>
          <strong>{payment.mode === 'CASH' ? 'Cash Amount' : 'Amount Paid'} :</strong>{' '}
          {formatAmount(payment.amountReceivedRupees)}
        </p>
        {payment.balanceAmountRupees > 0 && (
          <p>
            <strong>Balance Amount :</strong> {formatAmount(payment.balanceAmountRupees)}
          </p>
        )}
        {payment.chequeNumber && (
          <p>
            <strong>Cheque Number :</strong> {payment.chequeNumber}
            {payment.chequeDate ? ` · Cheque Date: ${formatDate(payment.chequeDate)}` : ''}
          </p>
        )}
        {payment.transactionReference && (
          <p>
            <strong>Transaction Reference :</strong> {payment.transactionReference}
          </p>
        )}
        <p>
          <strong>Amount in words :</strong> {amountInEnglishWords(payment.amountReceivedRupees)}
        </p>
      </section>

      <CashReceiverSignature includeDesignation />
    </article>
  )
}
