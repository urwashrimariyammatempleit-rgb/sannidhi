'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Check, Edit3, Plus, ShoppingBag, Trash2, X } from 'lucide-react'
import { createSalesItem, deleteSalesItem, getSalesItems, updateSalesItem } from '@/services/sales'
import type { SalesItem } from '@/types/sales'
import { formatRupees } from '@/utils/currency'

export function SalesMaster() {
  const [items, setItems] = useState<SalesItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [gstPercent, setGstPercent] = useState('0')
  const [saving, setSaving] = useState(false)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const refresh = useCallback(async () => {
    try {
      setItems(await getSalesItems())
      setError('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load sales items.')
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
    setName('')
    setPrice('')
    setGstPercent('0')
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

  function beginEdit(item: SalesItem) {
    setEditingId(item.id)
    setName(item.name)
    setPrice(String(item.priceRupees))
    setGstPercent(String(item.gstPercent))
    setActionError('')
    setSuccessMessage('')
    setShowForm(true)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setActionError('')
    setSuccessMessage('')

    const trimmedName = name.trim()
    const parsedPrice = Number(price)
    const parsedGst = gstPercent.trim() === '' ? 0 : Number(gstPercent)
    if (
      !trimmedName ||
      price.trim() === '' ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice < 0 ||
      !Number.isFinite(parsedGst) ||
      parsedGst < 0 ||
      parsedGst > 100
    ) {
      setActionError('Enter an item name, a valid price, and a GST percentage from 0 to 100.')
      return
    }

    const payload = {
      name: trimmedName,
      priceRupees: Math.round(parsedPrice * 100) / 100,
      gstPercent: Math.round(parsedGst * 100) / 100,
    }

    setSaving(true)
    try {
      if (editingId) {
        await updateSalesItem(editingId, payload)
        setSuccessMessage('Sales item updated.')
      } else {
        await createSalesItem({ ...payload, isActive: true })
        setSuccessMessage('Sales item added.')
      }
      closeForm()
      await refresh()
    } catch (requestError) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Unable to save this sales item.',
      )
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(item: SalesItem) {
    setActionError('')
    setSuccessMessage('')
    setUpdatingId(item.id)
    try {
      await updateSalesItem(item.id, { isActive: !item.isActive })
      setSuccessMessage(item.isActive ? 'Sales item deactivated.' : 'Sales item activated.')
      await refresh()
    } catch (requestError) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Unable to update item status.',
      )
    } finally {
      setUpdatingId(null)
    }
  }

  async function handleDelete(item: SalesItem) {
    if (!window.confirm(`Delete sales item "${item.name}"?`)) return
    setActionError('')
    setSuccessMessage('')
    setUpdatingId(item.id)
    try {
      await deleteSalesItem(item.id)
      if (editingId === item.id) closeForm()
      setSuccessMessage('Sales item deleted.')
      await refresh()
    } catch (requestError) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Unable to delete this sales item.',
      )
    } finally {
      setUpdatingId(null)
    }
  }

  return (
    <div className="coupons-master">
      <div className="settings-content-heading coupon-master-heading">
        <div>
          <span className="settings-eyebrow">TEMPLE MASTER</span>
          <h2>Sales Master</h2>
          <p>Manage the items, prices, and GST percentages used in Sales billing.</p>
        </div>
        <div className="coupon-master-actions">
          <button
            className="settings-primary-button"
            type="button"
            onClick={toggleForm}
            aria-expanded={showForm}
            aria-label={showForm ? 'Close sales item form' : 'Add new sales item'}
            title={showForm ? 'Close' : 'Add new sales item'}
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
              <h3>{editingId ? 'Edit sales item' : 'Add new sales item'}</h3>
              <p>GST is added on top of the price when a sales bill is made.</p>
            </div>
          </div>

          <div className="coupon-form-fields">
            <label className="coupon-field" htmlFor="sales-item-name">
              <span>Sales Item Name</span>
              <input
                id="sales-item-name"
                type="text"
                dir="auto"
                autoComplete="off"
                maxLength={120}
                placeholder="Item name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </label>
            <label className="coupon-field" htmlFor="sales-item-price">
              <span>Price (₹)</span>
              <input
                id="sales-item-price"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder="0.00"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                required
              />
            </label>
            <label className="coupon-field" htmlFor="sales-item-gst">
              <span>GST Percentage (%)</span>
              <input
                id="sales-item-gst"
                type="number"
                min="0"
                max="100"
                step="0.01"
                inputMode="decimal"
                placeholder="0"
                value={gstPercent}
                onChange={(event) => setGstPercent(event.target.value)}
              />
            </label>
          </div>

          <div className="coupon-form-footer">
            <div className="coupon-feedback" aria-live="polite">
              {actionError && <p className="form-error">{actionError}</p>}
            </div>
            <div className="coupon-form-actions">
              <button className="secondary-button" type="button" onClick={closeForm} disabled={saving}>
                Cancel
              </button>
              <button className="settings-primary-button" type="submit" disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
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
            <h3>Sales items</h3>
            <p>{items.length} items</p>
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
        {loading && items.length === 0 ? (
          <p className="coupon-empty-state">Loading sales items…</p>
        ) : items.length === 0 ? (
          <div className="coupon-empty-state">
            <span className="coupon-empty-icon">
              <ShoppingBag size={20} />
            </span>
            <strong>No sales items configured</strong>
            <span>Use the + button to add the items sold at the counter.</span>
          </div>
        ) : (
          <div className="coupon-table-wrap">
            <table className="coupon-table">
              <thead>
                <tr>
                  <th scope="col">Sales item</th>
                  <th scope="col">Price</th>
                  <th scope="col">GST %</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="coupon-table-name" dir="auto">{item.name}</td>
                    <td className="coupon-table-rate">{formatRupees(item.priceRupees)}</td>
                    <td>{item.gstPercent}%</td>
                    <td>
                      <span className={`coupon-status${item.isActive ? ' coupon-status-active' : ''}`}>
                        <span />
                        {item.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <div className="coupon-row-actions">
                        <button
                          className="table-action-button"
                          type="button"
                          onClick={() => beginEdit(item)}
                          aria-label={`Edit ${item.name}`}
                          title="Edit sales item"
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          className={`table-action-button ${item.isActive ? 'deactivate-action' : 'activate-action'}`}
                          type="button"
                          onClick={() => void toggleActive(item)}
                          disabled={updatingId === item.id}
                          aria-label={`${item.isActive ? 'Deactivate' : 'Activate'} ${item.name}`}
                          title={item.isActive ? 'Deactivate item' : 'Activate item'}
                        >
                          {item.isActive ? <X size={15} /> : <Check size={15} />}
                        </button>
                        <button
                          className="table-action-button"
                          type="button"
                          onClick={() => void handleDelete(item)}
                          disabled={updatingId === item.id}
                          aria-label={`Delete ${item.name}`}
                          title="Delete sales item"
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
