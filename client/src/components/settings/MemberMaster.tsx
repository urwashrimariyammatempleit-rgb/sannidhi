'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Edit3, Eye, FileSpreadsheet, Plus, Search, Trash2, X } from 'lucide-react'
import { createMember, deleteMember, getMembers, updateMember } from '@/services/members'
import type { NewSevedar, Sevedar } from '@/types/nityaSevaBooking'

const pageSizes = [10, 25, 50, 100]

const emptyForm: NewSevedar = { firstName: '', lastName: '', primaryMobile: '', address: '' }

function csvCell(value: string): string {
  const safeValue = /^[\t\r ]*[=+\-@]/.test(value) ? `'${value}` : value
  return `"${safeValue.replace(/"/g, '""')}"`
}

function formatDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-GB')
}

function fullName(member: Sevedar): string {
  return `${member.firstName} ${member.lastName}`.trim()
}

function validate(form: NewSevedar): string {
  if (!form.firstName.trim()) return 'First Name is required.'
  if (!form.lastName.trim()) return 'Last Name is required.'
  if (!/^\d{10}$/.test(form.primaryMobile.trim())) {
    return 'Primary Mobile Number must contain exactly 10 digits.'
  }
  if (!form.address.trim()) return 'Address is required.'
  return ''
}

type ModalMode = 'add' | 'edit' | 'view' | null

export function MemberMaster() {
  const [records, setRecords] = useState<Sevedar[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [searchText, setSearchText] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [mode, setMode] = useState<ModalMode>(null)
  const [selected, setSelected] = useState<Sevedar | null>(null)
  const [form, setForm] = useState<NewSevedar>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const savingRef = useRef(false)
  const firstFieldRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let isCurrent = true
    getMembers()
      .then((loaded) => {
        if (isCurrent) setRecords(loaded)
      })
      .catch((error: unknown) => {
        if (isCurrent) {
          setLoadError(error instanceof Error ? error.message : 'Unable to load members.')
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
    const sorted = [...records].sort((left, right) =>
      right.createdAt.localeCompare(left.createdAt),
    )
    if (!search) return sorted
    return sorted.filter((member) =>
      [member.firstName, member.lastName, fullName(member), member.primaryMobile, member.address]
        .some((value) => value.toLocaleLowerCase().includes(search)),
    )
  }, [records, searchText])

  const pageCount = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
  const visibleRecords = filteredRecords.slice((page - 1) * pageSize, page * pageSize)
  const firstEntry = filteredRecords.length === 0 ? 0 : (page - 1) * pageSize + 1
  const lastEntry = Math.min(page * pageSize, filteredRecords.length)

  function setField<K extends keyof NewSevedar>(field: K, value: NewSevedar[K]) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function openAdd() {
    setSelected(null)
    setForm(emptyForm)
    setActionError('')
    setSuccessMessage('')
    setMode('add')
  }

  function openEdit(member: Sevedar) {
    setSelected(member)
    setForm({
      firstName: member.firstName,
      lastName: member.lastName,
      primaryMobile: member.primaryMobile,
      address: member.address,
    })
    setActionError('')
    setSuccessMessage('')
    setMode('edit')
  }

  function openView(member: Sevedar) {
    setSelected(member)
    setActionError('')
    setMode('view')
  }

  function closeModal() {
    if (saving) return
    setMode(null)
    setSelected(null)
    setForm(emptyForm)
    setActionError('')
  }

  async function save(saveAndNext: boolean) {
    if (savingRef.current) return
    const validationError = validate(form)
    if (validationError) {
      setActionError(validationError)
      return
    }

    savingRef.current = true
    setSaving(true)
    setActionError('')
    setSuccessMessage('')
    const details: NewSevedar = {
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      primaryMobile: form.primaryMobile.trim(),
      address: form.address.trim(),
    }
    try {
      if (mode === 'edit' && selected) {
        const updated = await updateMember(selected.id, details)
        setRecords((current) => current.map((item) => (item.id === updated.id ? updated : item)))
        setSuccessMessage('Member updated.')
        setMode(null)
        setSelected(null)
        setForm(emptyForm)
      } else {
        const created = await createMember(details)
        setRecords((current) => [...current, created])
        setPage(1)
        if (saveAndNext) {
          setForm(emptyForm)
          setSuccessMessage(`${fullName(created)} saved. Enter the next sevadar.`)
          firstFieldRef.current?.focus()
        } else {
          setSuccessMessage('Sevadar registered.')
          setMode(null)
          setForm(emptyForm)
        }
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Unable to save this member.')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void save(false)
  }

  async function removeMember(member: Sevedar) {
    if (
      deletingId ||
      !window.confirm(`Are you sure you want to delete "${fullName(member)}"?`)
    ) {
      return
    }

    setActionError('')
    setSuccessMessage('')
    setDeletingId(member.id)
    try {
      await deleteMember(member.id)
      setRecords((current) => current.filter((item) => item.id !== member.id))
      setPage(1)
      setSuccessMessage('Member deleted.')
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Unable to delete this member.')
    } finally {
      setDeletingId(null)
    }
  }

  function exportRecords() {
    const rows = [
      ['First Name', 'Last Name', 'Full Name', 'Primary Mobile Number', 'Address', 'Registration Date'],
      ...filteredRecords.map((member) => [
        member.firstName,
        member.lastName,
        fullName(member),
        member.primaryMobile,
        member.address,
        formatDate(member.createdAt),
      ]),
    ]
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `members-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const isFormMode = mode === 'add' || mode === 'edit'

  return (
    <section className="nitya-seva-master">
      <div className="settings-content-heading deity-master-heading">
        <div>
          <span className="settings-eyebrow">TEMPLE MASTER</span>
          <h2>Member Master</h2>
          <p>Register and manage sevadars.</p>
        </div>
        <div className="deity-master-actions">
          <button
            className="secondary-button"
            type="button"
            onClick={exportRecords}
            disabled={filteredRecords.length === 0}
          >
            <FileSpreadsheet size={15} />
            Export Excel
          </button>
          <button className="settings-primary-button" type="button" onClick={openAdd}>
            <Plus size={16} />
            New Sevadar
          </button>
        </div>
      </div>

      {loadError && <p className="api-error" role="alert">{loadError}</p>}
      {actionError && !mode && <p className="api-error" role="alert">{actionError}</p>}
      {successMessage && <p className="form-success" role="status">{successMessage}</p>}

      <div className="deity-master-toolbar">
        <label className="deity-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search members"
            placeholder="Search name, mobile number or address"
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
        <p className="deity-empty-state" role="status">Loading members…</p>
      ) : loadError ? (
        <div className="deity-empty-state">
          <strong>Members could not be loaded</strong>
          <span>Check the API connection and try again.</span>
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="deity-empty-state">
          <strong>{searchText.trim() ? 'No matching members' : 'No members registered'}</strong>
          <span>
            {searchText.trim()
              ? 'Try another search or clear the search field.'
              : 'Register a sevadar to begin building the member list.'}
          </span>
        </div>
      ) : (
        <>
          <div className="nitya-seva-table-wrap">
            <table className="nitya-seva-table">
              <thead>
                <tr>
                  <th scope="col">Sl. No.</th>
                  <th scope="col">First Name</th>
                  <th scope="col">Last Name</th>
                  <th scope="col">Mobile Number</th>
                  <th scope="col">Address</th>
                  <th scope="col">Created Date</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleRecords.map((member, index) => (
                  <tr key={member.id}>
                    <td>{firstEntry + index}</td>
                    <td className="nitya-seva-name" dir="auto">{member.firstName}</td>
                    <td dir="auto">{member.lastName}</td>
                    <td>{member.primaryMobile}</td>
                    <td dir="auto">{member.address || '—'}</td>
                    <td>{formatDate(member.createdAt)}</td>
                    <td>
                      <div className="deity-row-actions">
                        <button
                          className="table-action-button"
                          type="button"
                          onClick={() => openView(member)}
                          aria-label={`View ${fullName(member)}`}
                          title="View"
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          className="table-action-button"
                          type="button"
                          onClick={() => openEdit(member)}
                          aria-label={`Edit ${fullName(member)}`}
                          title="Edit"
                          disabled={deletingId === member.id}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          className="table-action-button delete-group-action"
                          type="button"
                          onClick={() => void removeMember(member)}
                          aria-label={`Delete ${fullName(member)}`}
                          title="Delete"
                          disabled={deletingId === member.id}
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

      {mode && (
        <div className="deity-modal-backdrop">
          <section
            className="deity-modal nitya-seva-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="member-modal-title"
          >
            <header>
              <div>
                <span className="settings-eyebrow">MEMBER MASTER</span>
                <h3 id="member-modal-title">
                  {mode === 'edit'
                    ? 'Edit Member'
                    : mode === 'view'
                      ? 'Member Details'
                      : 'New Sevadar Registration'}
                </h3>
              </div>
              <button type="button" aria-label="Close" onClick={closeModal} disabled={saving}>
                <X size={18} />
              </button>
            </header>

            {mode === 'view' && selected ? (
              <>
                <dl className="member-details">
                  <div><dt>First Name</dt><dd dir="auto">{selected.firstName}</dd></div>
                  <div><dt>Last Name</dt><dd dir="auto">{selected.lastName}</dd></div>
                  <div><dt>Primary Mobile Number</dt><dd>{selected.primaryMobile}</dd></div>
                  <div><dt>Address</dt><dd dir="auto">{selected.address || '—'}</dd></div>
                  <div><dt>Registration Date</dt><dd>{formatDate(selected.createdAt)}</dd></div>
                </dl>
                <div className="deity-modal-actions nitya-seva-form-actions">
                  <button className="secondary-button" type="button" onClick={closeModal}>
                    Close
                  </button>
                </div>
              </>
            ) : (
              isFormMode && (
                <form onSubmit={handleSubmit} noValidate>
                  <section className="nitya-seva-form-section">
                    <div className="nitya-seva-form-grid">
                      <label className="coupon-field">
                        <span>First Name <b aria-hidden="true">*</b></span>
                        <input
                          ref={firstFieldRef}
                          type="text"
                          maxLength={120}
                          value={form.firstName}
                          onChange={(event) => setField('firstName', event.currentTarget.value)}
                          autoComplete="off"
                          autoFocus
                        />
                      </label>
                      <label className="coupon-field">
                        <span>Last Name <b aria-hidden="true">*</b></span>
                        <input
                          type="text"
                          maxLength={120}
                          value={form.lastName}
                          onChange={(event) => setField('lastName', event.currentTarget.value)}
                          autoComplete="off"
                        />
                      </label>
                      <label className="coupon-field">
                        <span>Primary Mobile Number <b aria-hidden="true">*</b></span>
                        <input
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          value={form.primaryMobile}
                          onChange={(event) =>
                            setField('primaryMobile', event.currentTarget.value.replace(/\D/g, ''))
                          }
                          autoComplete="off"
                        />
                      </label>
                      <label className="coupon-field">
                        <span>Address <b aria-hidden="true">*</b></span>
                        <textarea
                          rows={3}
                          maxLength={500}
                          value={form.address}
                          onChange={(event) => setField('address', event.currentTarget.value)}
                        />
                      </label>
                    </div>
                  </section>

                  {actionError && <p className="form-error" role="alert">{actionError}</p>}
                  {successMessage && mode === 'add' && (
                    <p className="form-success" role="status">{successMessage}</p>
                  )}

                  <div className="deity-modal-actions nitya-seva-form-actions">
                    <button
                      className="secondary-button"
                      type="button"
                      onClick={closeModal}
                      disabled={saving}
                    >
                      Back
                    </button>
                    {mode === 'add' && (
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => void save(true)}
                        disabled={saving}
                      >
                        Save &amp; Next
                      </button>
                    )}
                    <button className="settings-primary-button" type="submit" disabled={saving}>
                      {saving ? 'Saving…' : mode === 'edit' ? 'Update' : 'Save'}
                    </button>
                  </div>
                </form>
              )
            )}
          </section>
        </div>
      )}
    </section>
  )
}
