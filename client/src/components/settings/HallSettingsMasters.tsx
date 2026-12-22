'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Edit3, Plus, Trash2, X } from 'lucide-react'
import {
  createHall,
  createHallCharge,
  createHallFloor,
  deleteHall,
  deleteHallCharge,
  deleteHallFloor,
  getHalls,
  getHallCharges,
  getHallFloors,
  updateHall,
  updateHallCharge,
  updateHallFloor,
} from '@/services/hallSettings'
import type { Hall, HallCharge, HallFloor } from '@/types/hallSettings'
import { formatRupees } from '@/utils/currency'

export type HallSettingsMasterKind = 'floor-master' | 'hall-master' | 'hall-charges'

export function HallSettingsMasters({ kind }: { kind: HallSettingsMasterKind }) {
  const [floors, setFloors] = useState<HallFloor[]>([])
  const [halls, setHalls] = useState<Hall[]>([])
  const [charges, setCharges] = useState<HallCharge[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [floorId, setFloorId] = useState('')
  const [chargeName, setChargeName] = useState('')
  const [amount, setAmount] = useState('')
  const [cgstPercent, setCgstPercent] = useState('0')
  const [sgstPercent, setSgstPercent] = useState('0')
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      if (kind === 'floor-master') setFloors(await getHallFloors())
      if (kind === 'hall-master') {
        const [loadedFloors, loadedHalls] = await Promise.all([getHallFloors(), getHalls()])
        setFloors(loadedFloors)
        setHalls(loadedHalls)
      }
      if (kind === 'hall-charges') {
        const [loadedHalls, loadedCharges] = await Promise.all([getHalls(), getHallCharges()])
        setHalls(loadedHalls)
        setCharges(loadedCharges)
      }
      setError('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load records.')
    } finally {
      setLoading(false)
    }
  }, [kind])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh()
  }, [refresh])

  function resetForm() {
    setEditingId(null)
    setName('')
    setFloorId('')
    setChargeName('')
    setAmount('')
    setCgstPercent('0')
    setSgstPercent('0')
  }

  function openForm() {
    resetForm()
    setSuccessMessage('')
    setError('')
    setShowForm(true)
  }

  function closeForm() {
    if (saving) return
    resetForm()
    setShowForm(false)
  }

  function beginEditFloor(record: HallFloor) {
    resetForm()
    setEditingId(record.id)
    setName(record.name)
    setShowForm(true)
  }

  function beginEditHall(record: Hall) {
    resetForm()
    setEditingId(record.id)
    setName(record.name)
    setFloorId(record.floorId)
    setShowForm(true)
  }

  function beginEditCharge(record: HallCharge) {
    resetForm()
    setEditingId(record.id)
    setFloorId(record.hallId)
    setChargeName(record.chargeName)
    setAmount(String(record.amountRupees))
    setCgstPercent(String(record.cgstPercent))
    setSgstPercent(String(record.sgstPercent))
    setShowForm(true)
  }

  async function saveRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSuccessMessage('')
    setSaving(true)
    try {
      if (kind === 'floor-master') {
        if (!name.trim()) throw new Error('Enter a floor name.')
        if (editingId) await updateHallFloor(editingId, name.trim())
        else await createHallFloor(name.trim())
      } else if (kind === 'hall-master') {
        if (!name.trim()) throw new Error('Enter a hall name.')
        if (!floorId) throw new Error('Select a floor.')
        if (editingId) await updateHall(editingId, { name: name.trim(), floorId })
        else await createHall({ name: name.trim(), floorId })
      } else {
        if (!floorId) throw new Error('Select a hall.')
        if (!chargeName.trim()) throw new Error('Enter a charge name.')
        const amountValue = Number(amount)
        if (!Number.isFinite(amountValue) || amountValue < 0) {
          throw new Error('Enter a valid non-negative charge amount.')
        }
        const cgstValue = Number(cgstPercent)
        const sgstValue = Number(sgstPercent)
        if (
          !Number.isFinite(cgstValue) ||
          cgstValue < 0 ||
          cgstValue > 100 ||
          !Number.isFinite(sgstValue) ||
          sgstValue < 0 ||
          sgstValue > 100
        ) {
          throw new Error('CGST and SGST must be between 0 and 100.')
        }
        if (editingId) {
          await updateHallCharge(editingId, {
            hallId: floorId,
            chargeName: chargeName.trim(),
            amountRupees: amountValue,
            cgstPercent: cgstValue,
            sgstPercent: sgstValue,
          })
        } else {
          await createHallCharge({
            hallId: floorId,
            chargeName: chargeName.trim(),
            amountRupees: amountValue,
            cgstPercent: cgstValue,
            sgstPercent: sgstValue,
          })
        }
      }
      setSuccessMessage(editingId ? 'Record updated.' : 'Record added.')
      setSaving(false)
      closeForm()
      await refresh()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to save record.')
    } finally {
      setSaving(false)
    }
  }

  async function removeRecord(id: string, label: string) {
    if (!window.confirm(`Are you sure you want to delete "${label}"?`)) return
    setDeletingId(id)
    setError('')
    setSuccessMessage('')
    try {
      if (kind === 'floor-master') await deleteHallFloor(id)
      if (kind === 'hall-master') await deleteHall(id)
      if (kind === 'hall-charges') await deleteHallCharge(id)
      setSuccessMessage('Record deleted.')
      await refresh()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to delete record.')
    } finally {
      setDeletingId(null)
    }
  }

  const title =
    kind === 'floor-master'
      ? 'Floor Master'
      : kind === 'hall-master'
        ? 'Hall Master'
        : 'Hall Charges'
  const description =
    kind === 'floor-master'
      ? 'Add, edit and remove floors used by halls.'
      : kind === 'hall-master'
        ? 'Configure halls and assign each hall to a floor.'
        : 'Configure charge types and amounts for each hall.'

  return (
    <main className="settings-content master-page-content hall-settings-master">
      <div className="settings-content-heading coupon-master-heading">
        <div>
          <span className="settings-eyebrow">HALL BOOKING SETTINGS</span>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        <div className="coupon-master-actions">
          <button
            className="master-add-button"
            type="button"
            onClick={openForm}
            aria-label={`Add ${title}`}
          >
            <Plus size={18} />
          </button>
        </div>
      </div>

      {error && <p className="api-error" role="alert">{error}</p>}
      {successMessage && <p className="settings-success" role="status">{successMessage}</p>}

      {showForm && (
        <form className="coupon-form hall-master-form" onSubmit={saveRecord}>
          <div className="coupon-form-title">
            <span className="coupon-form-icon"><Plus size={17} /></span>
            <div>
              <h3>{editingId ? `Edit ${title}` : `Add ${title}`}</h3>
            </div>
            <button className="coupon-close-button" type="button" onClick={closeForm} aria-label="Close">
              <X size={16} />
            </button>
          </div>

          {kind === 'floor-master' && (
            <label className="coupon-field">
              <span>Floor Name</span>
              <input value={name} onChange={(event) => setName(event.target.value)} required autoFocus />
            </label>
          )}
          {kind === 'hall-master' && (
            <div className="coupon-form-fields">
              <label className="coupon-field">
                <span>Hall Name</span>
                <input value={name} onChange={(event) => setName(event.target.value)} required autoFocus />
              </label>
              <label className="coupon-field">
                <span>Floor</span>
                <select value={floorId} onChange={(event) => setFloorId(event.target.value)} required>
                  <option value="">Select floor</option>
                  {floors.map((floor) => <option key={floor.id} value={floor.id}>{floor.name}</option>)}
                </select>
              </label>
            </div>
          )}
          {kind === 'hall-charges' && (
            <div className="coupon-form-fields">
              <label className="coupon-field">
                <span>Hall</span>
                <select value={floorId} onChange={(event) => setFloorId(event.target.value)} required>
                  <option value="">Select hall</option>
                  {halls.map((hall) => <option key={hall.id} value={hall.id}>{hall.name}</option>)}
                </select>
              </label>
              <label className="coupon-field">
                <span>Charge Name</span>
                <input value={chargeName} onChange={(event) => setChargeName(event.target.value)} required />
              </label>
              <label className="coupon-field">
                <span>Amount (Rs.)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  required
                />
              </label>
              <label className="coupon-field">
                <span>CGST (%)</span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={cgstPercent}
                  onChange={(event) => setCgstPercent(event.target.value)}
                  required
                />
              </label>
              <label className="coupon-field">
                <span>SGST (%)</span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={sgstPercent}
                  onChange={(event) => setSgstPercent(event.target.value)}
                  required
                />
              </label>
            </div>
          )}
          <div className="coupon-form-actions">
            <button className="secondary-button" type="button" onClick={closeForm}>Cancel</button>
            <button className="settings-primary-button" type="submit" disabled={saving}>
              {saving ? 'Saving...' : editingId ? 'Update' : 'Add'}
            </button>
          </div>
        </form>
      )}

      <section className="coupon-list-section">
        {loading ? (
          <p className="coupon-empty-state">Loading records...</p>
        ) : kind === 'floor-master' ? (
          <table className="coupon-table">
            <thead><tr><th>Floor Name</th><th>Actions</th></tr></thead>
            <tbody>
              {floors.length === 0 ? (
                <tr><td colSpan={2} className="coupon-empty-state">No floors configured.</td></tr>
              ) : floors.map((floor) => (
                <tr key={floor.id}>
                  <td>{floor.name}</td>
                  <td>
                    <button className="table-action-button" type="button" onClick={() => beginEditFloor(floor)}><Edit3 size={15} /></button>
                    <button className="table-action-button" type="button" disabled={deletingId === floor.id} onClick={() => void removeRecord(floor.id, floor.name)}><Trash2 size={15} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : kind === 'hall-master' ? (
          <table className="coupon-table">
            <thead><tr><th>Hall Name</th><th>Floor</th><th>Actions</th></tr></thead>
            <tbody>
              {halls.length === 0 ? (
                <tr><td colSpan={3} className="coupon-empty-state">No halls configured.</td></tr>
              ) : halls.map((hall) => (
                <tr key={hall.id}>
                  <td>{hall.name}</td>
                  <td>{hall.floorName}</td>
                  <td>
                    <button className="table-action-button" type="button" onClick={() => beginEditHall(hall)}><Edit3 size={15} /></button>
                    <button className="table-action-button" type="button" disabled={deletingId === hall.id} onClick={() => void removeRecord(hall.id, hall.name)}><Trash2 size={15} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="coupon-table">
            <thead><tr><th>Hall</th><th>Charge Name</th><th>Amount (Rs.)</th><th>CGST (%)</th><th>SGST (%)</th><th>Actions</th></tr></thead>
            <tbody>
              {charges.length === 0 ? (
                <tr><td colSpan={6} className="coupon-empty-state">No hall charges configured.</td></tr>
              ) : charges.map((charge) => (
                <tr key={charge.id}>
                  <td>{charge.hallName}</td>
                  <td>{charge.chargeName}</td>
                  <td>{formatRupees(charge.amountRupees)}</td>
                  <td>{charge.cgstPercent.toFixed(2)}</td>
                  <td>{charge.sgstPercent.toFixed(2)}</td>
                  <td>
                    <button className="table-action-button" type="button" onClick={() => beginEditCharge(charge)}><Edit3 size={15} /></button>
                    <button className="table-action-button" type="button" disabled={deletingId === charge.id} onClick={() => void removeRecord(charge.id, charge.chargeName)}><Trash2 size={15} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  )
}
