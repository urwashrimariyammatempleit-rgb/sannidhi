'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Edit3, FileSpreadsheet, Plus, Search, Trash2, X } from 'lucide-react'
import { createDeity, deleteDeity, getDeities, updateDeity } from '@/services/deities'
import type { Deity } from '@/types/deity'

const pageSizes = [10, 25, 50, 100]

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`
}

export function DeityMaster() {
  const [deities, setDeities] = useState<Deity[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [searchText, setSearchText] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingDeity, setEditingDeity] = useState<Deity | null>(null)
  const [deityName, setDeityName] = useState('')
  const [saving, setSaving] = useState(false)
  const [deletingDeityId, setDeletingDeityId] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  useEffect(() => {
    let isCurrent = true
    getDeities()
      .then((loadedDeities) => {
        if (isCurrent) setDeities(loadedDeities)
      })
      .catch((requestError: unknown) => {
        if (isCurrent) {
          setLoadError(
            requestError instanceof Error ? requestError.message : 'Unable to load deities.',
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

  const filteredDeities = useMemo(() => {
    const search = searchText.trim().toLocaleLowerCase()
    if (!search) return deities
    return deities.filter((deity) => deity.name.toLocaleLowerCase().includes(search))
  }, [deities, searchText])

  const pageCount = Math.max(1, Math.ceil(filteredDeities.length / pageSize))
  const visibleDeities = filteredDeities.slice((page - 1) * pageSize, page * pageSize)
  const firstEntry = filteredDeities.length === 0 ? 0 : (page - 1) * pageSize + 1
  const lastEntry = Math.min(page * pageSize, filteredDeities.length)

  function openAddModal() {
    setEditingDeity(null)
    setDeityName('')
    setActionError('')
    setSuccessMessage('')
    setIsModalOpen(true)
  }

  function openEditModal(deity: Deity) {
    setEditingDeity(deity)
    setDeityName(deity.name)
    setActionError('')
    setSuccessMessage('')
    setIsModalOpen(true)
  }

  function closeModal() {
    if (saving) return
    setIsModalOpen(false)
    setEditingDeity(null)
    setDeityName('')
    setActionError('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = deityName.trim()
    if (!name) {
      setActionError('Enter a deity name.')
      return
    }

    setSaving(true)
    setActionError('')
    setSuccessMessage('')
    try {
      const savedDeity = editingDeity
        ? await updateDeity(editingDeity.id, { name })
        : await createDeity({ name })

      setDeities((current) =>
        editingDeity
          ? current.map((deity) => (deity.id === savedDeity.id ? savedDeity : deity))
          : [...current, savedDeity].sort((left, right) => left.name.localeCompare(right.name)),
      )
      setPage(1)
      setSuccessMessage(editingDeity ? 'Deity updated.' : 'Deity added.')
      setIsModalOpen(false)
      setEditingDeity(null)
      setDeityName('')
    } catch (requestError) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Unable to save this deity.',
      )
    } finally {
      setSaving(false)
    }
  }

  async function removeDeity(deity: Deity) {
    if (deletingDeityId || !window.confirm(`Delete deity "${deity.name}"?`)) return

    setActionError('')
    setSuccessMessage('')
    setDeletingDeityId(deity.id)
    try {
      await deleteDeity(deity.id)
      setDeities((current) => current.filter((item) => item.id !== deity.id))
      setPage(1)
      setSuccessMessage('Deity deleted.')
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to delete this deity. It may be associated with seva records.',
      )
    } finally {
      setDeletingDeityId(null)
    }
  }

  function exportDeities() {
    const csv = [
      ['Deity Name'],
      ...filteredDeities.map((deity) => [deity.name]),
    ]
      .map((row) => row.map(csvCell).join(','))
      .join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `deities-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <section className="deity-master">
      <div className="settings-content-heading deity-master-heading">
        <div>
          <span className="settings-eyebrow">SEVA / POOJA MASTER</span>
          <h2>Deity Master</h2>
          <p>Manage the deities available for temple seva and pooja records.</p>
        </div>
        <div className="deity-master-actions">
          <button
            className="secondary-button"
            type="button"
            onClick={exportDeities}
            disabled={filteredDeities.length === 0}
          >
            <FileSpreadsheet size={15} />
            Excel Export
          </button>
          <button className="settings-primary-button" type="button" onClick={openAddModal}>
            <Plus size={16} />
            Add Deity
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
            aria-label="Search deity names"
            placeholder="Search deity names"
            value={searchText}
            onChange={(event) => {
              setSearchText(event.currentTarget.value)
              setPage(1)
            }}
          />
        </label>
        <span className="deity-count">
          {filteredDeities.length} {filteredDeities.length === 1 ? 'deity' : 'deities'}
        </span>
      </div>

      {loading ? (
        <p className="deity-empty-state" role="status">Loading deities…</p>
      ) : loadError ? (
        <div className="deity-empty-state">
          <strong>Deities could not be loaded</strong>
          <span>Check the API connection and try again.</span>
        </div>
      ) : filteredDeities.length === 0 ? (
        <div className="deity-empty-state">
          <strong>{searchText.trim() ? 'No matching deities' : 'No deities available'}</strong>
          <span>
            {searchText.trim()
              ? 'Try another search or clear the search field.'
              : 'Add a deity to begin building the master list.'}
          </span>
        </div>
      ) : (
        <>
          <div className="deity-table-wrap">
            <table className="deity-table">
              <thead>
                <tr>
                  <th scope="col">Deity Name</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleDeities.map((deity) => (
                  <tr key={deity.id}>
                    <td className="deity-name" dir="auto">{deity.name}</td>
                    <td>
                      <div className="deity-row-actions">
                        <button
                          className="table-action-button"
                          type="button"
                          onClick={() => openEditModal(deity)}
                          aria-label={`Edit deity ${deity.name}`}
                          title="Edit deity"
                          disabled={deletingDeityId === deity.id}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          className="table-action-button delete-group-action"
                          type="button"
                          onClick={() => void removeDeity(deity)}
                          aria-label={`Delete deity ${deity.name}`}
                          title="Delete deity"
                          disabled={deletingDeityId === deity.id}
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
            <span>Showing {firstEntry}–{lastEntry} of {filteredDeities.length}</span>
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
            aria-labelledby="deity-modal-title"
          >
            <header>
              <div>
                <span className="settings-eyebrow">DEITY MASTER</span>
                <h3 id="deity-modal-title">{editingDeity ? 'Edit Deity' : 'Add Deity'}</h3>
                <p>Enter the deity name as it should appear in the master.</p>
              </div>
              <button
                type="button"
                aria-label="Close deity form"
                onClick={closeModal}
                disabled={saving}
              >
                <X size={18} />
              </button>
            </header>

            <form onSubmit={handleSubmit}>
              <label className="coupon-field" htmlFor="deity-name">
                <span>Deity Name</span>
                <input
                  id="deity-name"
                  type="text"
                  dir="auto"
                  autoComplete="off"
                  maxLength={120}
                  value={deityName}
                  onChange={(event) => {
                    setDeityName(event.currentTarget.value)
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
