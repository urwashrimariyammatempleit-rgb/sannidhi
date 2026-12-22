'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Edit3, FileSpreadsheet, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import {
  createNityaSeva,
  deleteNityaSeva,
  getNityaSevas,
  resetNityaSevaToken,
  updateNityaSeva,
} from '@/services/nityaSevas'
import {
  createShashwathaSeva,
  deleteShashwathaSeva,
  getShashwathaSevas,
  updateShashwathaSeva,
} from '@/services/shashwathaSevas'
import { getDeities } from '@/services/deities'
import type { Deity } from '@/types/deity'
import type { NityaSeva, NityaSevaDetails } from '@/types/nityaSeva'

const pageSizes = [10, 25, 50, 100]

type SevaMasterKind = 'nitya' | 'shashwatha'

type NityaSevaFormState = {
  sevaNumber: string
  deityId: string
  sevaName: string
  amount: string
  tokenPrefix: string
  bhatSevaPayment: string
  actualExpense: string
  sevaToGod: string
  minimumAmount: string
  ledgerName: string
  isAmountEditable: boolean
  requireSevedarDetails: boolean
  disableSevaDate: boolean
  isCapping: boolean
  linkWithInventory: boolean
}

const emptyForm: NityaSevaFormState = {
  sevaNumber: '',
  deityId: '',
  sevaName: '',
  amount: '',
  tokenPrefix: '',
  bhatSevaPayment: '0',
  actualExpense: '0',
  sevaToGod: '0',
  minimumAmount: '0',
  ledgerName: '',
  isAmountEditable: false,
  requireSevedarDetails: false,
  disableSevaDate: false,
  isCapping: false,
  linkWithInventory: false,
}

const amountFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const toggles: Array<{
  field: 'isAmountEditable' | 'requireSevedarDetails' | 'disableSevaDate' | 'linkWithInventory'
  label: string
}> = [
  { field: 'isAmountEditable', label: 'Is Amount Editable' },
  { field: 'requireSevedarDetails', label: 'Require Sevedar Details' },
  { field: 'disableSevaDate', label: 'Disable Seva Date' },
  { field: 'linkWithInventory', label: 'Link With Inventory' },
]

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`
}

function formFromRecord(record: NityaSeva): NityaSevaFormState {
  return {
    sevaNumber: record.sevaNumber === undefined ? '' : String(record.sevaNumber),
    deityId: record.deityId,
    sevaName: record.sevaName,
    amount: String(record.amount),
    tokenPrefix: record.tokenPrefix,
    bhatSevaPayment: String(record.bhatSevaPayment),
    actualExpense: String(record.actualExpense),
    sevaToGod: String(record.sevaToGod),
    minimumAmount: String(record.minimumAmount),
    ledgerName: record.ledgerName,
    isAmountEditable: record.isAmountEditable,
    requireSevedarDetails: record.requireSevedarDetails,
    disableSevaDate: record.disableSevaDate,
    isCapping: record.isCapping,
    linkWithInventory: record.linkWithInventory,
  }
}

function toDetails(form: NityaSevaFormState): NityaSevaDetails {
  return {
    ...(form.sevaNumber.trim() === '' ? {} : { sevaNumber: Number(form.sevaNumber) }),
    deityId: form.deityId,
    sevaName: form.sevaName.trim(),
    amount: Number(form.amount),
    tokenPrefix: form.tokenPrefix.trim(),
    bhatSevaPayment: Number(form.bhatSevaPayment || 0),
    actualExpense: Number(form.actualExpense || 0),
    sevaToGod: Number(form.sevaToGod || 0),
    minimumAmount: Number(form.minimumAmount || 0),
    ledgerName: form.ledgerName.trim(),
    isAmountEditable: form.isAmountEditable,
    requireSevedarDetails: form.requireSevedarDetails,
    disableSevaDate: form.disableSevaDate,
    isCapping: form.isCapping,
    linkWithInventory: form.linkWithInventory,
  }
}

export function NityaSevaMaster({ masterKind = 'nitya' }: { masterKind?: SevaMasterKind } = {}) {
  const { user } = useAuth()
  const isShashwatha = masterKind === 'shashwatha'
  const canResetTokens =
    !isShashwatha &&
    user?.roles.includes('ADMIN') === true &&
    user.moduleKeys.includes('settings')
  const sevaLabel = isShashwatha ? 'Shashwatha Seva' : 'Nitya Seva'
  const masterLabel = `${sevaLabel} Master`
  const apiName = isShashwatha ? 'Shashwatha Seva' : 'Nitya Seva'
  const loadRecords = isShashwatha ? getShashwathaSevas : getNityaSevas

  const [records, setRecords] = useState<NityaSeva[]>([])
  const [deities, setDeities] = useState<Deity[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [searchText, setSearchText] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingRecord, setEditingRecord] = useState<NityaSeva | null>(null)
  const [form, setForm] = useState<NityaSevaFormState>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null)
  const [resettingRecordId, setResettingRecordId] = useState<string | null>(null)
  const [resetTarget, setResetTarget] = useState<NityaSeva | null>(null)
  const [actionError, setActionError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const resetCancelButtonRef = useRef<HTMLButtonElement | null>(null)
  const resetTriggerRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    let isCurrent = true
    Promise.all([loadRecords(), getDeities()])
      .then(([loadedRecords, loadedDeities]) => {
        if (isCurrent) {
          setRecords(loadedRecords)
          setDeities(loadedDeities)
        }
      })
      .catch((requestError: unknown) => {
        if (isCurrent) {
          setLoadError(
            requestError instanceof Error
              ? requestError.message
              : `Unable to load ${apiName} records.`,
          )
        }
      })
      .finally(() => {
        if (isCurrent) setLoading(false)
      })

    return () => {
      isCurrent = false
    }
  }, [apiName, loadRecords])

  useEffect(() => {
    if (resetTarget) resetCancelButtonRef.current?.focus()
  }, [resetTarget])

  const filteredRecords = useMemo(() => {
    const search = searchText.trim().toLocaleLowerCase()
    if (!search) return records
    return records.filter(
      (record) =>
        (!isShashwatha && String(record.sevaNumber ?? '') === search) ||
        record.deityName.toLocaleLowerCase().includes(search) ||
        record.sevaName.toLocaleLowerCase().includes(search),
    )
  }, [isShashwatha, records, searchText])

  const pageCount = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
  const visibleRecords = filteredRecords.slice((page - 1) * pageSize, page * pageSize)
  const firstEntry = filteredRecords.length === 0 ? 0 : (page - 1) * pageSize + 1
  const lastEntry = Math.min(page * pageSize, filteredRecords.length)

  function setFormField<K extends keyof NityaSevaFormState>(
    field: K,
    value: NityaSevaFormState[K],
  ) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function openAddModal() {
    setEditingRecord(null)
    setForm(emptyForm)
    setActionError('')
    setSuccessMessage('')
    setIsModalOpen(true)
  }

  function openEditModal(record: NityaSeva) {
    setEditingRecord(record)
    setForm(formFromRecord(record))
    setActionError('')
    setSuccessMessage('')
    setIsModalOpen(true)
  }

  function closeModal() {
    if (saving) return
    setIsModalOpen(false)
    setEditingRecord(null)
    setForm(emptyForm)
    setActionError('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!deities.some((deity) => deity.id === form.deityId)) {
      setActionError('Select a deity from Deity Master.')
      return
    }

    if (!isShashwatha) {
      const number = Number(form.sevaNumber)
      if (!/^\d+$/.test(form.sevaNumber.trim()) || !Number.isSafeInteger(number) || number < 1) {
        setActionError('Enter a Seva Number (whole number, 1 or more).')
        return
      }
      if (records.some((record) => record.id !== editingRecord?.id && record.sevaNumber === number)) {
        setActionError(`Seva Number ${number} is already assigned to another Nitya Seva.`)
        return
      }
    }

    setSaving(true)
    setActionError('')
    setSuccessMessage('')
    try {
      const savedRecord: NityaSeva = editingRecord
        ? isShashwatha
          ? await updateShashwathaSeva(editingRecord.id, toDetails(form))
          : await updateNityaSeva(editingRecord.id, toDetails(form))
        : isShashwatha
          ? await createShashwathaSeva(toDetails(form))
          : await createNityaSeva(toDetails(form))

      setRecords((current) =>
        editingRecord
          ? current.map((record) => (record.id === savedRecord.id ? savedRecord : record))
          : [...current, savedRecord].sort(
              (left, right) =>
                (left.sevaNumber ?? Number.MAX_SAFE_INTEGER) - (right.sevaNumber ?? Number.MAX_SAFE_INTEGER) ||
                left.sevaName.localeCompare(right.sevaName),
            ),
      )
      setPage(1)
      setSuccessMessage(editingRecord ? `${sevaLabel} updated.` : `${sevaLabel} added.`)
      setIsModalOpen(false)
      setEditingRecord(null)
      setForm(emptyForm)
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : `Unable to save this ${sevaLabel} record.`,
      )
    } finally {
      setSaving(false)
    }
  }

  async function removeRecord(record: NityaSeva) {
    if (
      deletingRecordId ||
      resettingRecordId ||
      !window.confirm(`Are you sure you want to delete "${record.sevaName}" for ${record.deityName}?`)
    ) {
      return
    }

    setActionError('')
    setSuccessMessage('')
    setDeletingRecordId(record.id)
    try {
      if (isShashwatha) {
        await deleteShashwathaSeva(record.id)
      } else {
        await deleteNityaSeva(record.id)
      }
      setRecords((current) => current.filter((item) => item.id !== record.id))
      setPage(1)
      setSuccessMessage(`${sevaLabel} deleted.`)
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : `Unable to delete this ${sevaLabel} record.`,
      )
    } finally {
      setDeletingRecordId(null)
    }
  }

  function openResetConfirmation(record: NityaSeva) {
    if (deletingRecordId || resettingRecordId) return
    resetTriggerRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
    setActionError('')
    setSuccessMessage('')
    setResetTarget(record)
  }

  function closeResetConfirmation() {
    if (resettingRecordId) return
    setResetTarget(null)
    setActionError('')
    resetTriggerRef.current?.focus()
  }

  function handleResetDialogKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeResetConfirmation()
      return
    }

    if (event.key !== 'Tab') return
    const focusableButtons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
    )
    if (focusableButtons.length === 0) return
    const firstButton = focusableButtons[0]
    const lastButton = focusableButtons[focusableButtons.length - 1]

    if (event.shiftKey && document.activeElement === firstButton) {
      event.preventDefault()
      lastButton.focus()
    } else if (!event.shiftKey && document.activeElement === lastButton) {
      event.preventDefault()
      firstButton.focus()
    }
  }

  async function confirmTokenReset() {
    const record = resetTarget
    if (!record || deletingRecordId || resettingRecordId) return

    setActionError('')
    setSuccessMessage('')
    setResettingRecordId(record.id)
    try {
      await resetNityaSevaToken(record.id)
      setSuccessMessage(`Token number reset for ${record.sevaName}. The next token will start from 1.`)
      setResetTarget(null)
      resetTriggerRef.current?.focus()
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : `Unable to reset the token number for ${record.sevaName}.`,
      )
    } finally {
      setResettingRecordId(null)
    }
  }

  function exportRecords() {
    const rows = [
      [
        ...(isShashwatha ? [] : ['Seva No.']),
        'Deity Name',
        'Seva Name',
        'Token Prefix',
        'Amount (Rs.)',
        'Is Editable',
        'Bhat Seva Payment (Rs.)',
        'Actual Expense (Rs.)',
        'Seva to GOD (Rs.)',
        'Minimum Amount (Rs.)',
        'Ledger Name',
        'Require Sevedar Details',
        'Disable Seva Date',
        'Is Capping',
        'Link With Inventory',
      ],
      ...filteredRecords.map((record) => [
        ...(isShashwatha ? [] : [String(record.sevaNumber ?? '')]),
        record.deityName,
        record.sevaName,
        record.tokenPrefix,
        String(record.amount),
        record.isAmountEditable ? 'Yes' : 'No',
        String(record.bhatSevaPayment),
        String(record.actualExpense),
        String(record.sevaToGod),
        String(record.minimumAmount),
        record.ledgerName,
        record.requireSevedarDetails ? 'Yes' : 'No',
        record.disableSevaDate ? 'Yes' : 'No',
        record.isCapping ? 'Yes' : 'No',
        record.linkWithInventory ? 'Yes' : 'No',
      ]),
    ]
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    const filePrefix = isShashwatha ? 'shashwatha-sevas' : 'nitya-sevas'
    link.download = `${filePrefix}-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <section className="nitya-seva-master">
      <div className="settings-content-heading deity-master-heading">
        <div>
          <span className="settings-eyebrow">SEVA / POOJA MASTER</span>
          <h2>{masterLabel}</h2>
          <p>
            {isShashwatha
              ? 'Manage Shashwatha seva details and financial settings.'
              : 'Manage recurring seva details and financial settings.'}
          </p>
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
            Add {sevaLabel}
          </button>
        </div>
      </div>

      {loadError && <p className="api-error" role="alert">{loadError}</p>}
      {actionError && !isModalOpen && !resetTarget && <p className="api-error" role="alert">{actionError}</p>}
      {successMessage && <p className="form-success" role="status">{successMessage}</p>}

      <div className="deity-master-toolbar">
        <label className="deity-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search by deity or seva name"
            placeholder="Search deity or seva name"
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
        <p className="deity-empty-state" role="status">Loading {sevaLabel} records…</p>
      ) : loadError ? (
        <div className="deity-empty-state">
          <strong>{sevaLabel} records could not be loaded</strong>
          <span>Check the API connection and try again.</span>
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="deity-empty-state">
          <strong>
            {searchText.trim()
              ? `No matching ${sevaLabel} records`
              : `No ${sevaLabel} records available`}
          </strong>
          <span>
            {searchText.trim()
              ? 'Try another search or clear the search field.'
              : deities.length === 0
                ? `Add a deity in Deity Master before creating ${sevaLabel} records.`
                : `Add a ${sevaLabel} record to begin building the master list.`}
          </span>
        </div>
      ) : (
        <>
          <div className="nitya-seva-table-wrap">
            <table className="nitya-seva-table">
              <thead>
                <tr>
                  {!isShashwatha && <th scope="col">Seva No.</th>}
                  <th scope="col">Deity Name</th>
                  <th scope="col">Seva Name</th>
                  <th scope="col">Token Prefix</th>
                  <th scope="col">Amount (Rs.)</th>
                  <th scope="col">Is Editable</th>
                  <th scope="col">Minimum Amount (Rs.)</th>
                  <th scope="col">Bhat Seva Payment (Rs.)</th>
                  <th scope="col">Actual Expense (Rs.)</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleRecords.map((record) => (
                  <tr key={record.id}>
                    {!isShashwatha && <td className="nitya-seva-number">{record.sevaNumber ?? '—'}</td>}
                    <td className="nitya-seva-deity" dir="auto">{record.deityName}</td>
                    <td className="nitya-seva-name" dir="auto">{record.sevaName}</td>
                    <td>{record.tokenPrefix || '—'}</td>
                    <td>{amountFormatter.format(record.amount)}</td>
                    <td>{record.isAmountEditable ? 'Yes' : 'No'}</td>
                    <td>{amountFormatter.format(record.minimumAmount)}</td>
                    <td>{amountFormatter.format(record.bhatSevaPayment)}</td>
                    <td>{amountFormatter.format(record.actualExpense)}</td>
                    <td>
                      <div className="deity-row-actions">
                        <button
                          className="table-action-button"
                          type="button"
                          onClick={() => openEditModal(record)}
                          aria-label={`Edit ${sevaLabel} ${record.sevaName}`}
                          title={`Edit ${sevaLabel}`}
                          disabled={Boolean(deletingRecordId || resettingRecordId)}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          className="table-action-button delete-group-action"
                          type="button"
                          onClick={() => void removeRecord(record)}
                          aria-label={`Delete ${sevaLabel} ${record.sevaName}`}
                          title={`Delete ${sevaLabel}`}
                          disabled={Boolean(deletingRecordId || resettingRecordId)}
                        >
                          <Trash2 size={15} />
                        </button>
                        {canResetTokens && (
                          <button
                            className="table-action-button"
                            type="button"
                            onClick={() => openResetConfirmation(record)}
                            aria-label={`Reset token sequence for ${record.sevaName}`}
                            title="Reset token sequence"
                            disabled={Boolean(deletingRecordId || resettingRecordId)}
                          >
                            <RotateCcw
                              className={resettingRecordId === record.id ? 'token-reset-spinning' : undefined}
                              size={15}
                            />
                          </button>
                        )}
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
            aria-labelledby="nitya-seva-modal-title"
          >
            <header>
              <div>
                <span className="settings-eyebrow">{masterLabel.toUpperCase()}</span>
                <h3 id="nitya-seva-modal-title">
                  {editingRecord ? `Edit ${sevaLabel}` : `Add ${sevaLabel}`}
                </h3>
                <p>Enter the seva details and its financial settings.</p>
              </div>
              <button
                type="button"
                aria-label={`Close ${sevaLabel} form`}
                onClick={closeModal}
                disabled={saving}
              >
                <X size={18} />
              </button>
            </header>

            <form onSubmit={handleSubmit}>
              <section className="nitya-seva-form-section">
                <h4>Basic Details</h4>
                <div className="nitya-seva-form-grid">
                  {!isShashwatha && (
                    <label className="coupon-field">
                      <span>Seva Number <b aria-hidden="true">*</b></span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        step="1"
                        value={form.sevaNumber}
                        onChange={(event) => setFormField('sevaNumber', event.currentTarget.value)}
                        required
                      />
                    </label>
                  )}
                  <label className="coupon-field">
                    <span>Select Deity <b aria-hidden="true">*</b></span>
                    <select
                      value={form.deityId}
                      onChange={(event) => setFormField('deityId', event.currentTarget.value)}
                      required
                      disabled={deities.length === 0}
                    >
                      <option value="">
                        {deities.length === 0 ? 'No deities available' : 'Select deity'}
                      </option>
                      {deities.map((deity) => (
                        <option key={deity.id} value={deity.id}>{deity.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="coupon-field">
                    <span>Seva Name <b aria-hidden="true">*</b></span>
                    <input
                      type="text"
                      maxLength={120}
                      value={form.sevaName}
                      onChange={(event) => setFormField('sevaName', event.currentTarget.value)}
                      required
                    />
                  </label>
                  <label className="coupon-field">
                    <span>Amount (Rs.) <b aria-hidden="true">*</b></span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.amount}
                      onChange={(event) => setFormField('amount', event.currentTarget.value)}
                      required
                    />
                  </label>
                  <label className="coupon-field">
                    <span>Token Prefix</span>
                    <input
                      type="text"
                      maxLength={40}
                      value={form.tokenPrefix}
                      onChange={(event) => setFormField('tokenPrefix', event.currentTarget.value)}
                    />
                  </label>
                </div>
              </section>

              <section className="nitya-seva-form-section">
                <h4>Financial Details</h4>
                <div className="nitya-seva-form-grid nitya-seva-financial-grid">
                  <label className="coupon-field">
                    <span>Bhat Seva Payment (Rs.)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.bhatSevaPayment}
                      onChange={(event) => setFormField('bhatSevaPayment', event.currentTarget.value)}
                    />
                  </label>
                  <label className="coupon-field">
                    <span>Actual Expense (Rs.)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.actualExpense}
                      onChange={(event) => setFormField('actualExpense', event.currentTarget.value)}
                    />
                  </label>
                  <label className="coupon-field">
                    <span>Seva to GOD (Rs.)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.sevaToGod}
                      onChange={(event) => setFormField('sevaToGod', event.currentTarget.value)}
                    />
                  </label>
                  <label className="coupon-field">
                    <span>Minimum Amount (Rs.)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.minimumAmount}
                      onChange={(event) => setFormField('minimumAmount', event.currentTarget.value)}
                    />
                  </label>
                  <label className="coupon-field">
                    <span>Ledger Name</span>
                    <input
                      type="text"
                      maxLength={120}
                      value={form.ledgerName}
                      onChange={(event) => setFormField('ledgerName', event.currentTarget.value)}
                    />
                  </label>
                </div>
              </section>

              <section className="nitya-seva-form-section">
                <h4>Additional Settings</h4>
                <div className="nitya-seva-toggle-grid">
                  {toggles.map(({ field, label }) => (
                    <label className="nitya-seva-toggle" key={field}>
                      <input
                        type="checkbox"
                        checked={form[field]}
                        onChange={(event) => setFormField(field, event.currentTarget.checked)}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                  <label className="coupon-field">
                    <span>Is Capping</span>
                    <select
                      value={form.isCapping ? 'yes' : 'no'}
                      onChange={(event) => setFormField('isCapping', event.currentTarget.value === 'yes')}
                    >
                      <option value="no">No</option>
                      <option value="yes">Yes</option>
                    </select>
                  </label>
                </div>
              </section>

              {deities.length === 0 && (
                <p className="nitya-seva-deity-help" role="status">
                  Add a deity in Deity Master before creating {sevaLabel} records.
                </p>
              )}
              {actionError && <p className="form-error" role="alert">{actionError}</p>}

              <div className="deity-modal-actions nitya-seva-form-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={closeModal}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  className="settings-primary-button"
                  type="submit"
                  disabled={saving || deities.length === 0}
                >
                  {saving ? 'Saving…' : editingRecord ? 'Save Changes' : 'Submit'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {resetTarget && (
        <div className="deity-modal-backdrop token-reset-backdrop">
          <section
            className="deity-modal token-reset-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="token-reset-title"
            aria-describedby="token-reset-description"
            aria-busy={resettingRecordId === resetTarget.id}
            onKeyDown={handleResetDialogKeyDown}
          >
            <header>
              <div className="token-reset-heading">
                <span className="token-reset-icon" aria-hidden="true">
                  <RotateCcw size={19} />
                </span>
                <div>
                  <span className="settings-eyebrow">TOKEN MANAGEMENT</span>
                  <h3 id="token-reset-title">Reset token sequence?</h3>
                  <p>This action affects future bookings for this seva only.</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close reset confirmation"
                onClick={closeResetConfirmation}
                disabled={Boolean(resettingRecordId)}
              >
                <X size={18} />
              </button>
            </header>

            <dl className="token-reset-record">
              <div>
                <dt>Seva</dt>
                <dd>{resetTarget.sevaName}</dd>
              </div>
              <div>
                <dt>Deity</dt>
                <dd>{resetTarget.deityName}</dd>
              </div>
              {resetTarget.tokenPrefix && (
                <div>
                  <dt>Token prefix</dt>
                  <dd>{resetTarget.tokenPrefix}</dd>
                </div>
              )}
            </dl>

            <div className="token-reset-warning" id="token-reset-description">
              <strong>Next token number: 1</strong>
              <p>
                Previously issued receipts will not change. Restarting may reuse token
                numbers already issued for this seva, so confirm the reset is intended.
              </p>
            </div>

            {actionError && <p className="form-error" role="alert">{actionError}</p>}

            <div className="deity-modal-actions token-reset-actions">
              <button
                ref={resetCancelButtonRef}
                className="secondary-button"
                type="button"
                onClick={closeResetConfirmation}
                disabled={Boolean(resettingRecordId)}
              >
                Cancel
              </button>
              <button
                className="settings-primary-button"
                type="button"
                onClick={() => void confirmTokenReset()}
                disabled={Boolean(resettingRecordId)}
              >
                {resettingRecordId === resetTarget.id ? 'Resetting…' : 'Reset token to 1'}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  )
}
