import CashReceiverSignature from '@/components/CashReceiverSignature'
import type { SalesTransaction } from '@/types/sales'
import { amountInEnglishWords } from '@/utils/currency'

function formatReceiptDateTime(value: string): string {
  const date = new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value)).replace(/\//g, '-')
  const time = new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value))
  return `${date} ${time}`
}

function formatAmount(amount: number): string {
  return amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export default function SalesReceipt({ transaction }: { transaction: SalesTransaction }) {
  return (
    <article className="nitya-receipt-paper sales-receipt-paper">
      <header className="nitya-receipt-header">
        <h2>Sales Receipt</h2>
        {transaction.status === 'CANCELLED' && (
          <strong className="receipt-status-cancelled">CANCELLED</strong>
        )}
      </header>

      <section className="nitya-receipt-info">
        <div className="nitya-receipt-info-left">
          <p>
            <span>Receipt No :</span> <strong>{transaction.receiptNumber}</strong>
          </p>
        </div>
        <div className="nitya-receipt-info-right">
          <p>
            <span>Date :</span> <strong>{formatReceiptDateTime(transaction.createdAt)}</strong>
          </p>
        </div>
      </section>

      <table className="nitya-receipt-table sales-receipt-table">
        <colgroup>
          <col style={{ width: '6%' }} />
          <col style={{ width: '28%' }} />
          <col style={{ width: '13%' }} />
          <col style={{ width: '8%' }} />
          <col style={{ width: '10%' }} />
          <col style={{ width: '15%' }} />
          <col style={{ width: '20%' }} />
        </colgroup>
        <thead>
          <tr>
            <th>Sr.No.</th>
            <th>Item Name</th>
            <th>Rate (Rs.)</th>
            <th>Qty</th>
            <th>GST %</th>
            <th>GST (Rs.)</th>
            <th>Total (Rs.)</th>
          </tr>
        </thead>
        <tbody>
          {transaction.items.map((item, index) => (
            <tr key={item.salesItemId}>
              <td>{index + 1}</td>
              <td className="nitya-receipt-seva-name" dir="auto">{item.itemName}</td>
              <td>{formatAmount(item.unitPriceRupees)}</td>
              <td>{item.quantity}</td>
              <td>{item.gstPercent}%</td>
              <td>{formatAmount(item.gstRupees)}</td>
              <td>{formatAmount(item.totalRupees)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={6}>Total (Rs.)</th>
            <th>{formatAmount(transaction.totalAmountRupees)}</th>
          </tr>
        </tfoot>
      </table>

      <section className="nitya-receipt-payment">
        <p><strong>Payment By :</strong> {transaction.paymentMethod.toUpperCase()}</p>
        {transaction.bankName && (
          <p>
            <strong>Bank :</strong> {transaction.bankName}
            {transaction.bankAccountNumber
              ? ` (${transaction.bankAccountNumber})`
              : ''}
          </p>
        )}
        <p><strong>Taxable Amount :</strong> {formatAmount(transaction.taxableAmountRupees)}</p>
        <p><strong>GST Amount :</strong> {formatAmount(transaction.gstAmountRupees)}</p>
        <p><strong>Amount Paid :</strong> {formatAmount(transaction.totalAmountRupees)}</p>
        <p>
          <strong>Amount in words :</strong>{' '}
          {amountInEnglishWords(transaction.totalAmountRupees)}
        </p>
      </section>

      <CashReceiverSignature includeDesignation />
    </article>
  )
}
