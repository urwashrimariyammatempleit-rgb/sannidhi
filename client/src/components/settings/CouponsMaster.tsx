'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { Check, Edit3, Plus, Radio, Trash2, X } from 'lucide-react'
import { useCoupons } from '@/hooks/useCoupons'
import { createCoupon, deleteCoupon, updateCoupon } from '@/services/coupons'
import { getDeities } from '@/services/deities'
import { couponFunctionKeys, type Coupon } from '@/types/coupon'
import type { Deity } from '@/types/deity'
import { formatRupees } from '@/utils/currency'

function nextSerialPrefix(coupons: Coupon[]): string {
  const usedPrefixes = new Set(coupons.map((coupon) => coupon.serialPrefix.toUpperCase()))
  let number = 1
  while (usedPrefixes.has(`C${number}`)) number += 1
  return `C${number}`
}

export function CouponsMaster() {
  const { coupons, loading, error, liveUpdatesConnected, refresh } = useCoupons(false)
  const [deities, setDeities] = useState<Deity[]>([])
  const [deitiesLoading, setDeitiesLoading] = useState(true)
  const [deitiesError, setDeitiesError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingCouponId, setEditingCouponId] = useState<string | null>(null)
  const [serialPrefix, setSerialPrefix] = useState('C1')
  const [couponNameKn, setCouponNameKn] = useState('')
  const [deityId, setDeityId] = useState('')
  const [functionKey, setFunctionKey] = useState('')
  const [bhatSevaPayment, setBhatSevaPayment] = useState('0')
  const [rateRupees, setRateRupees] = useState('')
  const [saving, setSaving] = useState(false)
  const [updatingCouponId, setUpdatingCouponId] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  useEffect(() => {
    let isCurrent = true
    getDeities()
      .then((items) => {
        if (isCurrent) setDeities(items)
      })
      .catch((requestError: unknown) => {
        if (isCurrent) {
          setDeitiesError(
            requestError instanceof Error ? requestError.message : 'Unable to load deities.',
          )
        }
      })
      .finally(() => {
        if (isCurrent) setDeitiesLoading(false)
      })

    return () => {
      isCurrent = false
    }
  }, [])

  function resetForm() {
    setEditingCouponId(null)
    setSerialPrefix(nextSerialPrefix(coupons))
    setCouponNameKn('')
    setDeityId('')
    setFunctionKey('')
    setBhatSevaPayment('0')
    setRateRupees('')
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

  function beginEdit(coupon: Coupon) {
    setEditingCouponId(coupon.id)
    setSerialPrefix(coupon.serialPrefix)
    setCouponNameKn(coupon.nameKn)
    setDeityId(coupon.deityId ?? '')
    setFunctionKey(coupon.functionKey ?? '')
    setBhatSevaPayment(String(coupon.bhatSevaPaymentRupees))
    setRateRupees(String(coupon.rateRupees))
    setActionError('')
    setSuccessMessage('')
    setShowForm(true)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setActionError('')
    setSuccessMessage('')

    const trimmedName = couponNameKn.trim()
    const trimmedSerialPrefix = serialPrefix.trim().toUpperCase()
    const parsedRate = Number(rateRupees)
    const parsedBhat = bhatSevaPayment.trim() === '' ? 0 : Number(bhatSevaPayment)
    if (
      !trimmedName ||
      !/^C[1-9]\d{0,4}$/.test(trimmedSerialPrefix) ||
      !deityId ||
      rateRupees.trim() === '' ||
      !Number.isFinite(parsedRate) ||
      parsedRate < 0 ||
      !Number.isFinite(parsedBhat) ||
      parsedBhat < 0
    ) {
      setActionError('Enter a valid coupon prefix (for example C1), coupon name, deity, and amounts.')
      return
    }

    const payload = {
      serialPrefix: trimmedSerialPrefix,
      nameKn: trimmedName,
      deityId,
      functionKey: functionKey === '' ? null : (functionKey as Coupon['functionKey']),
      bhatSevaPaymentRupees: parsedBhat,
      rateRupees: parsedRate,
    }

    setSaving(true)
    try {
      if (editingCouponId) {
        await updateCoupon(editingCouponId, payload)
        setSuccessMessage('Coupon updated.')
      } else {
        await createCoupon({ ...payload, isActive: true })
        setSuccessMessage('Coupon added.')
      }

      closeForm()
      await refresh()
    } catch (requestError) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Unable to save this coupon.',
      )
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(coupon: Coupon) {
    setActionError('')
    setSuccessMessage('')
    setUpdatingCouponId(coupon.id)
    try {
      await updateCoupon(coupon.id, { isActive: !coupon.isActive })
      setSuccessMessage(coupon.isActive ? 'Coupon deactivated.' : 'Coupon activated.')
      await refresh()
    } catch (requestError) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Unable to update coupon status.',
      )
    } finally {
      setUpdatingCouponId(null)
    }
  }

  async function handleDelete(coupon: Coupon) {
    if (!window.confirm(`Delete coupon "${coupon.nameKn}"?`)) return
    setActionError('')
    setSuccessMessage('')
    setUpdatingCouponId(coupon.id)
    try {
      await deleteCoupon(coupon.id)
      if (editingCouponId === coupon.id) closeForm()
      setSuccessMessage('Coupon deleted.')
      await refresh()
    } catch (requestError) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Unable to delete this coupon.',
      )
    } finally {
      setUpdatingCouponId(null)
    }
  }

  return (
    <div className="coupons-master">
      <div className="settings-content-heading coupon-master-heading">
        <div>
          <span className="settings-eyebrow">TEMPLE MASTER</span>
          <h2>Coupons Master</h2>
          <p>Manage the coupons, function keys, and prices used in coupon billing.</p>
        </div>
        <div className="coupon-master-actions">
          <button
            className="settings-primary-button"
            type="button"
            onClick={toggleForm}
            aria-expanded={showForm}
            aria-label={showForm ? 'Close coupon form' : 'Add new coupon'}
            title={showForm ? 'Close' : 'Add new coupon'}
          >
            {showForm ? <X size={18} /> : <Plus size={18} />}
          </button>
          <span className={`live-status${liveUpdatesConnected ? ' live-status-connected' : ''}`}>
            <Radio size={14} />
            {liveUpdatesConnected ? 'Live updates on' : 'Connecting'}
          </span>
        </div>
      </div>

      {deitiesError && <p className="api-error" role="alert">{deitiesError}</p>}

      {showForm && (
        <form className="coupon-form" onSubmit={handleSubmit}>
          <div className="coupon-form-title">
            <span className="coupon-form-icon">
              {editingCouponId ? <Edit3 size={17} /> : <Plus size={18} />}
            </span>
            <div>
              <h3>{editingCouponId ? 'Edit coupon' : 'Add new coupon'}</h3>
              <p>Enter the coupon details used by the billing screen.</p>
            </div>
          </div>

          <div className="coupon-form-fields">
            <label className="coupon-field" htmlFor="coupon-name-kn">
              <span>Coupon Name</span>
              <input
                id="coupon-name-kn"
                type="text"
                dir="auto"
                autoComplete="off"
                maxLength={120}
                placeholder="ಕೂಪನ್ ಹೆಸರು / Coupon name"
                value={couponNameKn}
                onChange={(event) => setCouponNameKn(event.target.value)}
                required
              />
            </label>
            <label className="coupon-field" htmlFor="coupon-serial-prefix">
              <span>Coupon Unit Prefix</span>
              <input
                id="coupon-serial-prefix"
                type="text"
                autoComplete="off"
                maxLength={6}
                placeholder="C1"
                value={serialPrefix}
                onChange={(event) => setSerialPrefix(event.target.value.toUpperCase())}
                pattern="C[1-9][0-9]{0,4}"
                title="Use a prefix such as C1 or C8."
                required
              />
              <small>Each physical coupon unit receives its own number under this prefix.</small>
            </label>
            <label className="coupon-field" htmlFor="coupon-deity">
              <span>Select Deity</span>
              <select
                id="coupon-deity"
                value={deityId}
                onChange={(event) => setDeityId(event.target.value)}
                required
                disabled={deitiesLoading || deities.length === 0}
              >
                <option value="">Select a deity</option>
                {deities.map((deity) => (
                  <option key={deity.id} value={deity.id}>{deity.name}</option>
                ))}
              </select>
            </label>
            <label className="coupon-field" htmlFor="coupon-function-key">
              <span>Function Key</span>
              <select
                id="coupon-function-key"
                value={functionKey}
                onChange={(event) => setFunctionKey(event.target.value)}
              >
                <option value="">None</option>
                {couponFunctionKeys.map((key) => {
                  const owner = coupons.find(
                    (coupon) => coupon.functionKey === key && coupon.id !== editingCouponId,
                  )
                  return (
                    <option key={key} value={key} disabled={Boolean(owner)}>
                      {owner ? `${key} (used by ${owner.nameKn})` : key}
                    </option>
                  )
                })}
              </select>
            </label>
            <label className="coupon-field" htmlFor="coupon-bhat-seva">
              <span>Bhat Seva Payment (₹)</span>
              <input
                id="coupon-bhat-seva"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder="0.00"
                value={bhatSevaPayment}
                onChange={(event) => setBhatSevaPayment(event.target.value)}
              />
            </label>
            <label className="coupon-field" htmlFor="coupon-rate">
              <span>Price (₹)</span>
              <input
                id="coupon-rate"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder="0.00"
                value={rateRupees}
                onChange={(event) => setRateRupees(event.target.value)}
                required
              />
            </label>
          </div>
          {deities.length === 0 && !deitiesLoading && !deitiesError && (
            <p className="coupon-group-help" role="status">
              No deities exist. Add a deity in Deity Master first.
            </p>
          )}

          <div className="coupon-form-footer">
            <div className="coupon-feedback" aria-live="polite">
              {actionError && <p className="form-error">{actionError}</p>}
            </div>
            <div className="coupon-form-actions">
              <button className="secondary-button" type="button" onClick={closeForm} disabled={saving}>
                Cancel
              </button>
              <button
                className="settings-primary-button"
                type="submit"
                disabled={saving || deitiesLoading || deities.length === 0}
              >
                {saving ? 'Saving…' : 'Save Coupon'}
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
            <h3>Configured coupons</h3>
            <p>{coupons.length} coupons</p>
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
        {loading && coupons.length === 0 ? (
          <p className="coupon-empty-state">Loading configured coupons…</p>
        ) : coupons.length === 0 ? (
          <div className="coupon-empty-state">
            <span className="coupon-empty-icon">
              <Radio size={20} />
            </span>
            <strong>No coupons configured</strong>
            <span>Use the + button to add the temple’s coupons for billing.</span>
          </div>
        ) : (
          <div className="coupon-table-wrap">
            <table className="coupon-table">
              <thead>
                <tr>
                  <th scope="col">Coupon name</th>
                  <th scope="col">Unit prefix</th>
                  <th scope="col">Deity</th>
                  <th scope="col">Function key</th>
                  <th scope="col">Bhat Seva Payment</th>
                  <th scope="col">Price</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {coupons.map((coupon) => (
                  <tr key={coupon.id}>
                    <td className="coupon-table-name" dir="auto">{coupon.nameKn}</td>
                    <td>{coupon.serialPrefix}</td>
                    <td>{coupon.deityName ?? '—'}</td>
                    <td>{coupon.functionKey ?? '—'}</td>
                    <td className="coupon-table-rate">{formatRupees(coupon.bhatSevaPaymentRupees)}</td>
                    <td className="coupon-table-rate">{formatRupees(coupon.rateRupees)}</td>
                    <td>
                      <span className={`coupon-status${coupon.isActive ? ' coupon-status-active' : ''}`}>
                        <span />
                        {coupon.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <div className="coupon-row-actions">
                        <button
                          className="table-action-button"
                          type="button"
                          onClick={() => beginEdit(coupon)}
                          aria-label={`Edit ${coupon.nameKn}`}
                          title="Edit coupon"
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          className={`table-action-button ${coupon.isActive ? 'deactivate-action' : 'activate-action'}`}
                          type="button"
                          onClick={() => void toggleActive(coupon)}
                          disabled={updatingCouponId === coupon.id}
                          aria-label={`${coupon.isActive ? 'Deactivate' : 'Activate'} ${coupon.nameKn}`}
                          title={coupon.isActive ? 'Deactivate coupon' : 'Activate coupon'}
                        >
                          {coupon.isActive ? <X size={15} /> : <Check size={15} />}
                        </button>
                        <button
                          className="table-action-button"
                          type="button"
                          onClick={() => void handleDelete(coupon)}
                          disabled={updatingCouponId === coupon.id}
                          aria-label={`Delete ${coupon.nameKn}`}
                          title="Delete coupon"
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
