'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Check, Edit3, Landmark, Plus, Trash2, X } from 'lucide-react'
import { createBank, deleteBank, getBanks, updateBank } from '@/services/banks'
import type { Bank } from '@/types/bank'

export function BankMaster() {
  const [banks, setBanks] = useState<Bank[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [bankName, setBankName] = useState('')
  const [branch, setBranch] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [ifscCode, setIfscCode] = useState('')
  const [isDefault, setIsDefault] = useState(false)
  const [saving, setSaving] = useState(false)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const refresh = useCallback(async () => {
    try {
      setBanks(await getBanks())
      setError('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load banks.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh()
  }, [refresh])

  function resetForm() {
    setEditingId(null)
    setBankName('')
    setBranch('')
    setAccountNumber('')
    setIfscCode('')
    setIsDefault(false)
  }

  function closeForm() {
    resetForm()
    setShowForm(false)
  }

  function toggleForm() {
    if (showForm) {
      closeForm()
      return
    }
    resetForm()
    setActionError('')
    setSuccessMessage('')
    setShowForm(true)
  }

  function beginEdit(bank: Bank) {
    setEditingId(bank.id)
    setBankName(bank.bankName)
    setBranch(bank.branch)
    setAccountNumber(bank.accountNumber)
    setIfscCode(bank.ifscCode)
    setIsDefault(bank.isDefaultCouponBank === true)
    setActionError('')
    setSuccessMessage('')
    setShowForm(true)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setActionError('')
    setSuccessMessage('')

    if (!bankName.trim() || !branch.trim() || !accountNumber.trim() || !ifscCode.trim()) {
      setActionError('Bank Name, Branch, Account Number and IFSC Code are all required.')
      return
    }

    const editingBank = banks.find((bank) => bank.id === editingId)
    if (isDefault && editingBank && !editingBank.isActive) {
      setActionError('Only an active bank can be the default coupon bank.')
      return
    }

    const payload = {
      bankName: bankName.trim(),
      branch: branch.trim(),
      accountNumber: accountNumber.trim(),
      ifscCode: ifscCode.trim().toUpperCase(),
      isDefaultCouponBank: isDefault,
    }

    setSaving(true)
    try {
      if (editingId) {
        await updateBank(editingId, payload)
        setSuccessMessage('Bank updated.')
      } else {
        await createBank({ ...payload, isActive: true })
        setSuccessMessage('Bank added.')
      }
      closeForm()
      await refresh()
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : 'Unable to save this bank.')
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(bank: Bank) {
    setActionError('')
    setSuccessMessage('')
    setUpdatingId(bank.id)
    try {
      await updateBank(bank.id, { isActive: !bank.isActive })
      setSuccessMessage(bank.isActive ? 'Bank marked inactive.' : 'Bank marked active.')
      await refresh()
    } catch (requestError) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Unable to update bank status.',
      )
    } finally {
      setUpdatingId(null)
    }
  }

  async function setDefaultBank(bank: Bank) {
    setActionError('')
    setSuccessMessage('')
    setUpdatingId(bank.id)
    try {
      await updateBank(bank.id, { isDefaultCouponBank: !bank.isDefaultCouponBank })
      setSuccessMessage(
        bank.isDefaultCouponBank ? 'Default coupon bank cleared.' : 'Default coupon bank updated.',
      )
      await refresh()
    } catch (requestError) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Unable to update default bank.',
      )
    } finally {
      setUpdatingId(null)
    }
  }

  async function handleDelete(bank: Bank) {
    if (!window.confirm(`Remove bank "${bank.bankName} – ${bank.branch}"?`)) return
    setActionError('')
    setSuccessMessage('')
    setUpdatingId(bank.id)
    try {
      await deleteBank(bank.id)
      if (editingId === bank.id) closeForm()
      setSuccessMessage('Bank removed.')
      await refresh()
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : 'Unable to remove this bank.')
    } finally {
      setUpdatingId(null)
    }
  }

  return (
    <div className="coupons-master">
      <div className="settings-content-heading coupon-master-heading">
        <div>
          <span className="settings-eyebrow">TEMPLE MASTER</span>
          <h2>Bank Master</h2>
          <p>Manage the temple bank accounts offered for UPI payments.</p>
        </div>
        <div className="coupon-master-actions">
          <button
            className="settings-primary-button"
            type="button"
            onClick={toggleForm}
            aria-expanded={showForm}
            aria-label={showForm ? 'Close bank form' : 'Add new bank'}
            title={showForm ? 'Close' : 'Add new bank'}
          >
            {showForm ? <X size={18} /> : <Plus size={18} />}
          </button>
        </div>
      </div>

      {showForm && (
        <form className="coupon-form" onSubmit={handleSubmit}>
          <div className="coupon-form-title">
            <span className="coupon-form-icon">
              {editingId ? <Edit3 size={17} /> : <Plus size={18} />}
            </span>
            <div>
              <h3>{editingId ? 'Edit bank' : 'Add new bank'}</h3>
              <p>All fields are required.</p>
            </div>
          </div>

          <div className="coupon-form-fields">
            <label className="coupon-field" htmlFor="bank-name">
              <span>Bank Name</span>
              <input
                id="bank-name"
                type="text"
                autoComplete="off"
                maxLength={120}
                value={bankName}
                onChange={(event) => setBankName(event.target.value)}
                required
              />
            </label>
            <label className="coupon-field" htmlFor="bank-branch">
              <span>Branch</span>
              <input
                id="bank-branch"
                type="text"
                autoComplete="off"
                maxLength={120}
                value={branch}
                onChange={(event) => setBranch(event.target.value)}
                required
              />
            </label>
            <label className="coupon-field" htmlFor="bank-account">
              <span>Account Number</span>
              <input
                id="bank-account"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={24}
                value={accountNumber}
                onChange={(event) => setAccountNumber(event.target.value)}
                required
              />
            </label>
            <label className="coupon-field" htmlFor="bank-ifsc">
              <span>IFSC Code</span>
              <input
                id="bank-ifsc"
                type="text"
                autoComplete="off"
                maxLength={11}
                placeholder="e.g. KARB0000001"
                value={ifscCode}
                onChange={(event) => setIfscCode(event.target.value.toUpperCase())}
                required
              />
            </label>
          </div>
          <label className="bank-default-field">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(event) => setIsDefault(event.target.checked)}
            />
            <span>Default Coupon Bank (preselected for UPI in Coupon Billing)</span>
          </label>

          <div className="coupon-form-footer">
            <div className="coupon-feedback" aria-live="polite">
              {actionError && <p className="form-error">{actionError}</p>}
            </div>
            <div className="coupon-form-actions">
              <button className="secondary-button" type="button" onClick={closeForm} disabled={saving}>
                Cancel
              </button>
              <button className="settings-primary-button" type="submit" disabled={saving}>
                {saving ? 'Saving…' : 'Submit'}
              </button>
            </div>
          </div>
        </form>
      )}

      {!showForm && (actionError || successMessage) && (
        <div className="coupon-feedback" aria-live="polite">
          {actionError && <p className="form-error">{actionError}</p>}
          {!actionError && successMessage && <p className="form-success">{successMessage}</p>}
        </div>
      )}

      <section className="coupon-list-section">
        <div className="coupon-list-heading">
          <div>
            <h3>Banks</h3>
            <p>{banks.length} banks</p>
          </div>
          <button
            className="refresh-button"
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
          >
            Refresh
          </button>
        </div>

        {error && <p className="api-error" role="alert">{error}</p>}
        {loading && banks.length === 0 ? (
          <p className="coupon-empty-state">Loading banks…</p>
        ) : banks.length === 0 ? (
          <div className="coupon-empty-state">
            <span className="coupon-empty-icon">
              <Landmark size={20} />
            </span>
            <strong>No banks configured</strong>
            <span>Use the + button to add a temple bank account.</span>
          </div>
        ) : (
          <div className="coupon-table-wrap">
            <table className="coupon-table">
              <thead>
                <tr>
                  <th scope="col">S.No.</th>
                  <th scope="col">Bank Name</th>
                  <th scope="col">Branch</th>
                  <th scope="col">Account Number</th>
                  <th scope="col">IFSC Code</th>
                  <th scope="col">Status</th>
                  <th scope="col">Default Coupon Bank</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {banks.map((bank, index) => (
                  <tr key={bank.id}>
                    <td>{index + 1}</td>
                    <td className="coupon-table-name">{bank.bankName}</td>
                    <td>{bank.branch}</td>
                    <td>{bank.accountNumber}</td>
                    <td>{bank.ifscCode}</td>
                    <td>
                      <button
                        className={`bank-status-toggle ${bank.isActive ? 'bank-status-active' : 'bank-status-inactive'}`}
                        type="button"
                        onClick={() => void toggleActive(bank)}
                        disabled={updatingId === bank.id}
                        aria-label={`${bank.bankName} is ${bank.isActive ? 'active' : 'inactive'}. Click to ${bank.isActive ? 'deactivate' : 'activate'}`}
                        title={bank.isActive ? 'Active – click to deactivate' : 'Inactive – click to activate'}
                      >
                        {bank.isActive ? <Check size={16} /> : <X size={16} />}
                      </button>
                    </td>
                    <td>
                      <input
                        type="radio"
                        name="default-coupon-bank"
                        className="bank-default-radio"
                        checked={bank.isDefaultCouponBank === true}
                        readOnly
                        disabled={!bank.isActive || updatingId === bank.id}
                        onClick={() => void setDefaultBank(bank)}
                        aria-label={`Default coupon bank: ${bank.bankName} ${bank.branch}`}
                        title={
                          bank.isActive
                            ? bank.isDefaultCouponBank
                              ? 'Default – click to clear'
                              : 'Set as default coupon bank'
                            : 'Only an active bank can be the default'
                        }
                      />
                    </td>
                    <td>
                      <div className="coupon-row-actions">
                        <button
                          className="table-action-button"
                          type="button"
                          onClick={() => beginEdit(bank)}
                          aria-label={`Edit ${bank.bankName}`}
                          title="Edit bank"
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          className="table-action-button"
                          type="button"
                          onClick={() => void handleDelete(bank)}
                          disabled={updatingId === bank.id}
                          aria-label={`Remove ${bank.bankName}`}
                          title="Remove bank"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
