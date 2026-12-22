'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Edit3, FileSpreadsheet, Plus, Search, Trash2, X } from 'lucide-react'
import {
  createDonationType,
  deleteDonationType,
  getDonationTypes,
  updateDonationType,
} from '@/services/donationTypes'
import type { DonationType, DonationTypeDetails } from '@/types/donationType'

const pageSizes = [10, 25, 50, 100]

type DonationTypeFormState = {
  donationType: string
  amount: string
  isCorpusFund: boolean
  ledgerName: string
  linkWithInventory: boolean
}

const emptyForm: DonationTypeFormState = {
  donationType: '',
  amount: '',
  isCorpusFund: false,
  ledgerName: '',
  linkWithInventory: false,
}

const amountFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function csvCell(value: string): string {
  const safeValue = /^[\t\r ]*[=+\-@]/.test(value) ? `'${value}` : value
  return `"${safeValue.replace(/"/g, '""')}"`
}

function formFromRecord(record: DonationType): DonationTypeFormState {
  return {
    donationType: record.donationType,
    amount: String(record.amount),
    isCorpusFund: record.isCorpusFund,
    ledgerName: record.ledgerName,
    linkWithInventory: record.linkWithInventory,
  }
}

function toDetails(form: DonationTypeFormState): DonationTypeDetails {
  return {
    donationType: form.donationType.trim(),
    amount: Number(form.amount || 0),
    isCorpusFund: form.isCorpusFund,
    ledgerName: form.ledgerName.trim(),
    linkWithInventory: form.linkWithInventory,
  }
}

export function DonationTypeMaster() {
  const [records, setRecords] = useState<DonationType[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [searchText, setSearchText] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingRecord, setEditingRecord] = useState<DonationType | null>(null)
  const [form, setForm] = useState<DonationTypeFormState>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  useEffect(() => {
    let isCurrent = true
    getDonationTypes()
      .then((loadedRecords) => {
        if (isCurrent) setRecords(loadedRecords)
      })
      .catch((requestError: unknown) => {
        if (isCurrent) {
          setLoadError(
            requestError instanceof Error
              ? requestError.message
              : 'Unable to load Donation Type records.',
          )
        }
      })
      .finally(() => {
        if (isCurrent) setLoading(false)
      })

    return () => {
      isCurrent = false
    }
  }, [])

  const filteredRecords = useMemo(() => {
    const search = searchText.trim().toLocaleLowerCase()
    if (!search) return records
    return records.filter(
      (record) =>
        record.donationType.toLocaleLowerCase().includes(search) ||
        record.ledgerName.toLocaleLowerCase().includes(search),
    )
  }, [records, searchText])

  const pageCount = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
  const visibleRecords = filteredRecords.slice((page - 1) * pageSize, page * pageSize)
  const firstEntry = filteredRecords.length === 0 ? 0 : (page - 1) * pageSize + 1
  const lastEntry = Math.min(page * pageSize, filteredRecords.length)

  function setFormField<K extends keyof DonationTypeFormState>(
    field: K,
    value: DonationTypeFormState[K],
  ) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function openAddForm() {
    setEditingRecord(null)
    setForm(emptyForm)
    setActionError('')
    setSuccessMessage('')
    setIsModalOpen(true)
  }

  function openEditForm(record: DonationType) {
    setEditingRecord(record)
    setForm(formFromRecord(record))
    setActionError('')
    setSuccessMessage('')
    setIsModalOpen(true)
  }

  function closeForm() {
    if (saving) return
    setIsModalOpen(false)
    setEditingRecord(null)
    setForm(emptyForm)
    setActionError('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setActionError('')
    setSuccessMessage('')
    try {
      const savedRecord = editingRecord
        ? await updateDonationType(editingRecord.id, toDetails(form))
        : await createDonationType(toDetails(form))

      setRecords((current) =>
        (editingRecord
          ? current.map((record) => record.id === savedRecord.id ? savedRecord : record)
          : [...current, savedRecord]
        ).sort((left, right) => left.donationType.localeCompare(right.donationType)),
      )
      setPage(1)
      setSuccessMessage(editingRecord ? 'Donation Type updated.' : 'Donation Type added.')
      setIsModalOpen(false)
      setEditingRecord(null)
      setForm(emptyForm)
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to save this Donation Type.',
      )
    } finally {
      setSaving(false)
    }
  }

  async function removeRecord(record: DonationType) {
    if (
      deletingRecordId ||
      !window.confirm(`Are you sure you want to delete "${record.donationType}"?`)
    ) {
      return
    }

    setActionError('')
    setSuccessMessage('')
    setDeletingRecordId(record.id)
    try {
      await deleteDonationType(record.id)
      setRecords((current) => current.filter((item) => item.id !== record.id))
      setPage(1)
      setSuccessMessage('Donation Type deleted.')
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to delete this Donation Type.',
      )
    } finally {
      setDeletingRecordId(null)
    }
  }

  function exportRecords() {
    const rows = [
      ['Donation Type', 'Donation Amount (Rs.)', 'Is Corpus Fund', 'Ledger Name', 'Link With Inventory'],
      ...filteredRecords.map((record) => [
        record.donationType,
        String(record.amount),
        record.isCorpusFund ? 'Yes' : 'No',
        record.ledgerName,
        record.linkWithInventory ? 'Yes' : 'No',
      ]),
    ]
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `donation-types-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <section className="nitya-seva-master">
      <div className="settings-content-heading deity-master-heading">
        <div>
          <span className="settings-eyebrow">SEVA / POOJA MASTER</span>
          <h2>Donation Type Master</h2>
          <p>Manage donation types and their financial settings.</p>
        </div>
        <div className="deity-master-actions">
          <button
            className="secondary-button"
            type="button"
            onClick={exportRecords}
            disabled={filteredRecords.length === 0}
          >
            <FileSpreadsheet size={15} />
            Excel Export
          </button>
          <button className="settings-primary-button" type="button" onClick={openAddForm}>
            <Plus size={16} />
            Add Donation Type
          </button>
        </div>
      </div>

      {loadError && <p className="api-error" role="alert">{loadError}</p>}
      {actionError && !isModalOpen && <p className="api-error" role="alert">{actionError}</p>}
      {successMessage && <p className="form-success" role="status">{successMessage}</p>}

      <div className="deity-master-toolbar">
        <label className="deity-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search donation types"
            placeholder="Search donation type or ledger"
            value={searchText}
            onChange={(event) => {
              setSearchText(event.currentTarget.value)
              setPage(1)
            }}
          />
        </label>
        <span className="deity-count">
          {filteredRecords.length} {filteredRecords.length === 1 ? 'record' : 'records'}
        </span>
      </div>

      {loading ? (
        <p className="deity-empty-state" role="status">Loading Donation Type records…</p>
      ) : loadError ? (
        <div className="deity-empty-state">
          <strong>Donation Type records could not be loaded</strong>
          <span>Check the API connection and try again.</span>
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="deity-empty-state">
          <strong>
            {searchText.trim() ? 'No matching Donation Type records' : 'No Donation Type records available'}
          </strong>
          <span>
            {searchText.trim()
              ? 'Try another search or clear the search field.'
              : 'Add a Donation Type record to begin building the master list.'}
          </span>
        </div>
      ) : (
        <>
          <div className="nitya-seva-table-wrap">
            <table className="nitya-seva-table">
              <thead>
                <tr>
                  <th scope="col">Donation Type</th>
                  <th scope="col">Donation Amount (Rs.)</th>
                  <th scope="col">Is Corpus Fund</th>
                  <th scope="col">Ledger Name</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleRecords.map((record) => (
                  <tr key={record.id}>
                    <td className="nitya-seva-name" dir="auto">{record.donationType}</td>
                    <td>{amountFormatter.format(record.amount)}</td>
                    <td>{record.isCorpusFund ? 'Yes' : 'No'}</td>
                    <td dir="auto">{record.ledgerName || '—'}</td>
                    <td>
                      <div className="deity-row-actions">
                        <button
                          className="table-action-button"
                          type="button"
                          onClick={() => openEditForm(record)}
                          aria-label={`Edit Donation Type ${record.donationType}`}
                          title="Edit Donation Type"
                          disabled={deletingRecordId === record.id}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          className="table-action-button delete-group-action"
                          type="button"
                          onClick={() => void removeRecord(record)}
                          aria-label={`Delete Donation Type ${record.donationType}`}
                          title="Delete Donation Type"
                          disabled={deletingRecordId === record.id}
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

          <div className="deity-pagination">
            <span>Showing {firstEntry}–{lastEntry} of {filteredRecords.length}</span>
            <label>
              Entries per page
              <select
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.currentTarget.value))
                  setPage(1)
                }}
              >
                {pageSizes.map((size) => (
                  <option key={size} value={size}>{size}</option>
                ))}
              </select>
            </label>
            <div className="deity-page-controls">
              <button
                type="button"
                aria-label="Previous page"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                ‹
              </button>
              <span>Page {page} of {pageCount}</span>
              <button
                type="button"
                aria-label="Next page"
                disabled={page >= pageCount}
                onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
              >
                ›
              </button>
            </div>
          </div>
        </>
      )}

      {isModalOpen && (
        <div className="deity-modal-backdrop">
          <section
            className="deity-modal nitya-seva-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="donation-type-modal-title"
          >
            <header>
              <div>
                <span className="settings-eyebrow">DONATION TYPE MASTER</span>
                <h3 id="donation-type-modal-title">
                  {editingRecord ? 'Edit Donation Type' : 'Add Donation Type'}
                </h3>
                <p>Enter the donation type and its financial settings.</p>
              </div>
              <button
                type="button"
                aria-label="Close Donation Type form"
                onClick={closeForm}
                disabled={saving}
              >
                <X size={18} />
              </button>
            </header>

            <form onSubmit={handleSubmit}>
              <section className="nitya-seva-form-section">
                <h4>Basic Details</h4>
                <div className="nitya-seva-form-grid">
                  <label className="coupon-field">
                    <span>Donation Type <b aria-hidden="true">*</b></span>
                    <input
                      type="text"
                      maxLength={120}
                      value={form.donationType}
                      onChange={(event) => setFormField('donationType', event.currentTarget.value)}
                      autoComplete="off"
                      required
                    />
                  </label>
                  <label className="coupon-field">
                    <span>Donation Amount (Rs.)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.amount}
                      onChange={(event) => setFormField('amount', event.currentTarget.value)}
                    />
                  </label>
                </div>
              </section>

              <section className="nitya-seva-form-section">
                <h4>Financial Details</h4>
                <div className="nitya-seva-form-grid">
                  <label className="coupon-field">
                    <span>Ledger Name</span>
                    <input
                      type="text"
                      maxLength={120}
                      value={form.ledgerName}
                      onChange={(event) => setFormField('ledgerName', event.currentTarget.value)}
                    />
                  </label>
                  <div className="nitya-seva-toggle-grid">
                    <label className="nitya-seva-toggle">
                      <input
                        type="checkbox"
                        checked={form.isCorpusFund}
                        onChange={(event) => setFormField('isCorpusFund', event.currentTarget.checked)}
                      />
                      <span>Is Corpus Fund</span>
                    </label>
                    <label className="nitya-seva-toggle">
                      <input
                        type="checkbox"
                        checked={form.linkWithInventory}
                        onChange={(event) => setFormField('linkWithInventory', event.currentTarget.checked)}
                      />
                      <span>Link With Inventory</span>
                    </label>
                  </div>
                </div>
              </section>

              {actionError && <p className="form-error" role="alert">{actionError}</p>}

              <div className="deity-modal-actions nitya-seva-form-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                >
                  Back
                </button>
                <button className="settings-primary-button" type="submit" disabled={saving}>
                  {saving ? 'Saving…' : editingRecord ? 'Update' : 'Submit'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  )
}
