import type { CouponTransaction } from '@/types/couponTransaction'
import { amountInEnglishWords } from '@/utils/currency'

function formatReceiptDateTime(value: string): { date: string; time: string } {
  const date = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value))
  const time = new Intl.DateTimeFormat('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value))
  return { date, time }
}

function formatReceiptAmount(amount: number): string {
  return `Rs. ${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export default function CouponThermalReceipt({
  transaction,
}: {
  transaction: CouponTransaction
}) {
  const { date, time } = formatReceiptDateTime(transaction.createdAt)

  return (
    <div className="coupon-receipt-print">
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
          <strong>
            {date}
            <br />
            {time}
          </strong>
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
            <th scope="col">Seva Name</th>
            <th scope="col">Qty</th>
            <th scope="col">Amt. (Rs.)</th>
          </tr>
        </thead>
        {transaction.items.map((item, index) => (
          <tbody key={item.couponId}>
            <tr>
              <td className="thermal-receipt-cell-number">{index + 1}</td>
              <td className="thermal-receipt-cell-name" dir="auto">
                {item.couponName}
              </td>
              <td>{item.quantity}</td>
              <td>{formatReceiptAmount(item.totalRupees)}</td>
            </tr>
            {item.couponNumbers && item.couponNumbers.length > 0 && (
              <tr className="thermal-receipt-coupon-numbers">
                <td colSpan={4}>
                  {item.couponNumbers.map((couponNumber) => (
                    <strong key={couponNumber}>{couponNumber}</strong>
                  ))}
                </td>
              </tr>
            )}
          </tbody>
        ))}
      </table>

      <div className="thermal-receipt-total">
        <span>Total</span>
        <strong>{formatReceiptAmount(transaction.totalAmountRupees)}</strong>
      </div>
      <div className="thermal-receipt-payment-mode">
        <span>Payment Mode</span>
        <strong>{transaction.paymentMethod.toUpperCase()}</strong>
      </div>
      <p className="thermal-receipt-amount-words">
        ( {amountInEnglishWords(transaction.totalAmountRupees)} )
      </p>
      <footer className="thermal-receipt-thanks">Thank You !</footer>
    </div>
  )
}
