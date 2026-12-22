'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Edit3, FileSpreadsheet, Plus, Search, Trash2, X } from 'lucide-react'
import type { NamedMasterApi, NamedMasterEntry } from '@/types/namedMaster'

const pageSizes = [10, 25, 50, 100]

type NamedMasterProps = {
  title: string
  entryLabel: string
  description: string
  filePrefix: string
  api: NamedMasterApi
}

function csvCell(value: string): string {
  const safeValue = /^[\t\r ]*[=+\-@]/.test(value) ? `'${value}` : value
  return `"${safeValue.replace(/"/g, '""')}"`
}

export function NamedMaster({
  title,
  entryLabel,
  description,
  filePrefix,
  api,
}: NamedMasterProps) {
  const [records, setRecords] = useState<NamedMasterEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [searchText, setSearchText] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingRecord, setEditingRecord] = useState<NamedMasterEntry | null>(null)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  useEffect(() => {
    let isCurrent = true
    api.list()
      .then((loadedRecords) => {
        if (isCurrent) setRecords(loadedRecords)
      })
      .catch((requestError: unknown) => {
        if (isCurrent) {
          setLoadError(
            requestError instanceof Error
              ? requestError.message
              : `Unable to load ${entryLabel} records.`,
          )
        }
      })
      .finally(() => {
        if (isCurrent) setLoading(false)
      })

    return () => {
      isCurrent = false
    }
  }, [api, entryLabel])

  const filteredRecords = useMemo(() => {
    const search = searchText.trim().toLocaleLowerCase()
    if (!search) return records
    return records.filter((record) => record.name.toLocaleLowerCase().includes(search))
  }, [records, searchText])

  const pageCount = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
  const visibleRecords = filteredRecords.slice((page - 1) * pageSize, page * pageSize)
  const firstEntry = filteredRecords.length === 0 ? 0 : (page - 1) * pageSize + 1
  const lastEntry = Math.min(page * pageSize, filteredRecords.length)

  function openAddModal() {
    setEditingRecord(null)
    setName('')
    setActionError('')
    setSuccessMessage('')
    setIsModalOpen(true)
  }

  function openEditModal(record: NamedMasterEntry) {
    setEditingRecord(record)
    setName(record.name)
    setActionError('')
    setSuccessMessage('')
    setIsModalOpen(true)
  }

  function closeModal() {
    if (saving) return
    setIsModalOpen(false)
    setEditingRecord(null)
    setName('')
    setActionError('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const normalizedName = name.trim()
    if (!normalizedName) {
      setActionError(`Enter a ${entryLabel.toLowerCase()} name.`)
      return
    }

    setSaving(true)
    setActionError('')
    setSuccessMessage('')
    try {
      const savedRecord = editingRecord
        ? await api.update(editingRecord.id, { name: normalizedName })
        : await api.create({ name: normalizedName })

      setRecords((current) =>
        (editingRecord
          ? current.map((record) => record.id === savedRecord.id ? savedRecord : record)
          : [...current, savedRecord]
        ).sort((left, right) => left.name.localeCompare(right.name)),
      )
      setPage(1)
      setSuccessMessage(
        editingRecord ? `${entryLabel} updated.` : `${entryLabel} added.`,
      )
      setIsModalOpen(false)
      setEditingRecord(null)
      setName('')
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : `Unable to save this ${entryLabel.toLowerCase()}.`,
      )
    } finally {
      setSaving(false)
    }
  }

  async function removeRecord(record: NamedMasterEntry) {
    if (
      deletingRecordId ||
      !window.confirm(`Are you sure you want to delete "${record.name}"?`)
    ) {
      return
    }

    setActionError('')
    setSuccessMessage('')
    setDeletingRecordId(record.id)
    try {
      await api.remove(record.id)
      setRecords((current) => current.filter((item) => item.id !== record.id))
      setPage(1)
      setSuccessMessage(`${entryLabel} deleted.`)
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : `Unable to delete this ${entryLabel.toLowerCase()}.`,
      )
    } finally {
      setDeletingRecordId(null)
    }
  }

  function exportRecords() {
    const rows = [
      [`${entryLabel} Name`],
      ...filteredRecords.map((record) => [record.name]),
    ]
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${filePrefix}-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <section className="deity-master">
      <div className="settings-content-heading deity-master-heading">
        <div>
          <span className="settings-eyebrow">SEVA / POOJA MASTER</span>
          <h2>{title}</h2>
          <p>{description}</p>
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
          <button className="settings-primary-button" type="button" onClick={openAddModal}>
            <Plus size={16} />
            Add {entryLabel}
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
            aria-label={`Search ${entryLabel.toLowerCase()} names`}
            placeholder={`Search ${entryLabel.toLowerCase()} names`}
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
        <p className="deity-empty-state" role="status">Loading {entryLabel.toLowerCase()} records…</p>
      ) : loadError ? (
        <div className="deity-empty-state">
          <strong>{entryLabel} records could not be loaded</strong>
          <span>Check the API connection and try again.</span>
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="deity-empty-state">
          <strong>
            {searchText.trim()
              ? `No matching ${entryLabel.toLowerCase()} records`
              : `No ${entryLabel.toLowerCase()} records available`}
          </strong>
          <span>
            {searchText.trim()
              ? 'Try another search or clear the search field.'
              : `Add a ${entryLabel.toLowerCase()} to begin building the master list.`}
          </span>
        </div>
      ) : (
        <>
          <div className="deity-table-wrap">
            <table className="deity-table">
              <thead>
                <tr>
                  <th scope="col">{entryLabel} Name</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleRecords.map((record) => (
                  <tr key={record.id}>
                    <td className="deity-name" dir="auto">{record.name}</td>
                    <td>
                      <div className="deity-row-actions">
                        <button
                          className="table-action-button"
                          type="button"
                          onClick={() => openEditModal(record)}
                          aria-label={`Edit ${entryLabel} ${record.name}`}
                          title={`Edit ${entryLabel}`}
                          disabled={deletingRecordId === record.id}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          className="table-action-button delete-group-action"
                          type="button"
                          onClick={() => void removeRecord(record)}
                          aria-label={`Delete ${entryLabel} ${record.name}`}
                          title={`Delete ${entryLabel}`}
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
            className="deity-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="named-master-modal-title"
          >
            <header>
              <div>
                <span className="settings-eyebrow">{title.toUpperCase()}</span>
                <h3 id="named-master-modal-title">
                  {editingRecord ? `Edit ${entryLabel}` : `Add ${entryLabel}`}
                </h3>
                <p>Enter the name as it should appear in the master.</p>
              </div>
              <button
                type="button"
                aria-label={`Close ${entryLabel} form`}
                onClick={closeModal}
                disabled={saving}
              >
                <X size={18} />
              </button>
            </header>

            <form onSubmit={handleSubmit}>
              <label className="coupon-field" htmlFor="named-master-entry-name">
                <span>{entryLabel} Name</span>
                <input
                  id="named-master-entry-name"
                  type="text"
                  dir="auto"
                  autoComplete="off"
                  maxLength={120}
                  value={name}
                  onChange={(event) => {
                    setName(event.currentTarget.value)
                    setActionError('')
                  }}
                  autoFocus
                  required
                />
              </label>

              {actionError && <p className="form-error" role="alert">{actionError}</p>}

              <div className="deity-modal-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={closeModal}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button className="settings-primary-button" type="submit" disabled={saving}>
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  )
}
