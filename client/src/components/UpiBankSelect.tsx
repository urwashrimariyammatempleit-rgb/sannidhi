import { useEffect, useState } from 'react'
import { getBanks } from '@/services/banks'
import type { Bank } from '@/types/bank'

type UpiBankSelectProps = {
  id: string
  bankId: string
  onChange: (bankId: string) => void
  disabled?: boolean
}

// Same bank list and default as Coupon Billing: active banks, with the default coupon bank preselected.
export default function UpiBankSelect({ id, bankId, onChange, disabled }: UpiBankSelectProps) {
  const [banks, setBanks] = useState<Bank[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    getBanks(true)
      .then((activeBanks) => {
        if (cancelled) return
        setBanks(activeBanks)
        setError('')
        if (!bankId || !activeBanks.some((bank) => bank.id === bankId)) {
          onChange(activeBanks.find((bank) => bank.isDefaultCouponBank)?.id ?? '')
        }
      })
      .catch((requestError: unknown) => {
        if (cancelled) return
        setBanks([])
        setError(requestError instanceof Error ? requestError.message : 'Unable to load bank accounts.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // Load once when UPI is chosen; the parent remounts this component for each UPI selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const selected = banks.find((bank) => bank.id === bankId)

  return (
    <div className="cb-field upi-bank-field">
      <label htmlFor={id}>Select Bank *</label>
      {loading && banks.length === 0 ? (
        <small>Loading bank accounts…</small>
      ) : error ? (
        <p className="form-error" role="alert">{error}</p>
      ) : banks.length === 0 ? (
        <p className="form-error" role="alert">
          No active bank accounts available. Please add a bank in Temple Master.
        </p>
      ) : (
        <select
          id={id}
          className="cb-bank-select"
          value={bankId}
          disabled={disabled}
          required
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">Select bank</option>
          {banks.map((bank) => (
            <option key={bank.id} value={bank.id}>
              {bank.bankName} – {bank.branch}
            </option>
          ))}
        </select>
      )}
      {selected && (
        <small className="upi-bank-details">
          A/c {selected.accountNumber} · IFSC {selected.ifscCode}
        </small>
      )}
    </div>
  )
}
