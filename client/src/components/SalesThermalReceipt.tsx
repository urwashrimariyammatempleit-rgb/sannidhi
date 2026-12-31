import type { SalesTransaction } from '@/types/sales'

function formatReceiptDateTime(value: string): { date: string; time: string } {
  const parsed = new Date(value)
  const date = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(parsed)
  const time = new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(parsed)
  return { date, time }
}

function formatAmount(amount: number): string {
  return `Rs. ${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export default function SalesThermalReceipt({
  transaction,
}: {
  transaction: SalesTransaction
}) {
  const { date, time } = formatReceiptDateTime(transaction.createdAt)

  return (
    <div className="coupon-receipt-print sales-coupon-receipt-print">
      {transaction.status === 'CANCELLED' && (
        <div className="receipt-status-cancelled" style={{ marginBottom: '2mm', textAlign: 'center' }}>
          CANCELLED
        </div>
      )}
      <header className="thermal-receipt-header">
        <h2>ಶ್ರೀ ಮಾರಿಯಮ್ಮ ದೇವಸ್ಥಾನ,</h2>
        <p>ಉರ್ವ, ಬೋಳೂರು, ಮಂಗಳೂರು<br />(ದ.ಕ.) - 06.</p>
        <strong>Mob.: 9481186662</strong>
      </header>

      <div className="thermal-receipt-meta">
        <div className="thermal-receipt-meta-left">
          <span>R.No.:</span>
          <strong>{transaction.receiptNumber}</strong>
        </div>
        <div className="thermal-receipt-meta-right">
          <span>Date :</span>
          <strong>{date}<br />{time}</strong>
        </div>
      </div>

      <table className="thermal-receipt-table">
        <colgroup>
          <col className="thermal-receipt-col-number" />
          <col className="thermal-receipt-col-name" />
          <col className="thermal-receipt-col-quantity" />
          <col className="thermal-receipt-col-amount" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Sr. No.</th>
            <th scope="col">Item Name</th>
            <th scope="col">Qty</th>
            <th scope="col">Amt. (Rs.)</th>
          </tr>
        </thead>
        <tbody>
          {transaction.items.map((item, index) => (
            <tr className="sales-coupon-item-row" key={item.salesItemId}>
              <td className="thermal-receipt-cell-number">{index + 1}</td>
              <td className="thermal-receipt-cell-name" dir="auto">{item.itemName}</td>
              <td>{item.quantity}</td>
              <td>{formatAmount(item.totalRupees)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="thermal-receipt-tax-row sales-coupon-tax-first">
        <span>Taxable Amount</span>
        <strong>{formatAmount(transaction.taxableAmountRupees)}</strong>
      </div>
      <div className="thermal-receipt-tax-row sales-coupon-tax-last">
        <span>GST Amount</span>
        <strong>{formatAmount(transaction.gstAmountRupees)}</strong>
      </div>
      <div className="thermal-receipt-total">
        <span>Total</span>
        <strong>{formatAmount(transaction.totalAmountRupees)}</strong>
      </div>
      <div className="thermal-receipt-payment-mode">
        <span>Payment Mode</span>
        <strong>{transaction.paymentMethod.toUpperCase()}</strong>
      </div>
      {transaction.bankName && (
        <div className="thermal-receipt-tax-row">
          <span>Bank</span>
          <strong>{transaction.bankName}</strong>
        </div>
      )}
      <footer className="thermal-receipt-thanks">Thank You !</footer>
    </div>
  )
}
