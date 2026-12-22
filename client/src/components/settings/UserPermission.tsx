'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Edit3, ShieldCheck, Trash2 } from 'lucide-react'
import {
  deletePermission,
  getModuleOptions,
  getPermissions,
  getUsers,
  savePermission,
} from '@/services/auth'
import { userRoleLabels } from '@/types/user'
import type { ErpModuleOption, StaffUser, UserPermissionRecord, UserRole } from '@/types/user'

const roleOrder: UserRole[] = ['COUNTER_USER', 'ADMIN', 'REPORT_USER']

export function UserPermission() {
  const [users, setUsers] = useState<StaffUser[]>([])
  const [modules, setModules] = useState<ErpModuleOption[]>([])
  const [permissions, setPermissions] = useState<UserPermissionRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [userId, setUserId] = useState('')
  const [roles, setRoles] = useState<UserRole[]>([])
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])
  const [availableChoice, setAvailableChoice] = useState<string[]>([])
  const [selectedChoice, setSelectedChoice] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const refresh = useCallback(async () => {
    try {
      const [loadedUsers, loadedModules, loadedPermissions] = await Promise.all([
        getUsers(),
        getModuleOptions(),
        getPermissions(),
      ])
      setUsers(loadedUsers)
      setModules(loadedModules.modules)
      setPermissions(loadedPermissions)
      setError('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load permissions.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh()
  }, [refresh])

  const available = modules.filter((module) => !selectedKeys.includes(module.key))
  const selected = modules.filter((module) => selectedKeys.includes(module.key))

  function resetForm() {
    setUserId('')
    setRoles([])
    setSelectedKeys([])
    setAvailableChoice([])
    setSelectedChoice([])
  }

  function loadUser(nextUserId: string) {
    setUserId(nextUserId)
    setAvailableChoice([])
    setSelectedChoice([])
    const existing = permissions.find((entry) => entry.userId === nextUserId)
    setRoles(existing?.roles ?? [])
    setSelectedKeys(existing?.moduleKeys ?? [])
  }

  function readChoices(event: React.ChangeEvent<HTMLSelectElement>): string[] {
    return Array.from(event.target.selectedOptions, (option) => option.value)
  }

  function moveRight(all: boolean) {
    const keys = all ? available.map((module) => module.key) : availableChoice
    setSelectedKeys((current) => [...new Set([...current, ...keys])])
    setAvailableChoice([])
  }

  function moveLeft(all: boolean) {
    const keys = all ? selected.map((module) => module.key) : selectedChoice
    setSelectedKeys((current) => current.filter((key) => !keys.includes(key)))
    setSelectedChoice([])
  }

  function toggleRole(role: UserRole) {
    setRoles((current) =>
      current.includes(role) ? current.filter((entry) => entry !== role) : [...current, role],
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setActionError('')
    setSuccessMessage('')
    if (!userId) {
      setActionError('Select a user.')
      return
    }
    if (roles.length === 0) {
      setActionError('Select at least one user type.')
      return
    }
    setSaving(true)
    try {
      await savePermission({ userId, roles, moduleKeys: selectedKeys })
      setSuccessMessage('Permissions saved.')
      resetForm()
      await refresh()
    } catch (requestError) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Unable to save permissions.',
      )
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(entry: UserPermissionRecord) {
    if (!window.confirm(`Remove all permissions for "${entry.userName}"?`)) return
    setActionError('')
    setSuccessMessage('')
    setBusyId(entry.userId)
    try {
      await deletePermission(entry.userId)
      if (userId === entry.userId) resetForm()
      setSuccessMessage('Permissions removed.')
      await refresh()
    } catch (requestError) {
      setActionError(
        requestError instanceof Error ? requestError.message : 'Unable to remove permissions.',
      )
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="coupons-master">
      <div className="settings-content-heading coupon-master-heading">
        <div>
          <span className="settings-eyebrow">TEMPLE MASTER</span>
          <h2>User Permission</h2>
          <p>Choose the user types and ERP modules each staff member can use.</p>
        </div>
      </div>

      <form className="coupon-form" onSubmit={handleSubmit}>
        <div className="coupon-form-fields">
          <label className="coupon-field" htmlFor="permission-user">
            <span>Select User *</span>
            <select id="permission-user" value={userId} onChange={(event) => loadUser(event.target.value)}>
              <option value="">Select user</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name} ({user.username})
                </option>
              ))}
            </select>
          </label>
        </div>

        <fieldset className="permission-roles">
          <legend>User Types</legend>
          {roleOrder.map((role) => (
            <label key={role} className="bank-default-field">
              <input type="checkbox" checked={roles.includes(role)} onChange={() => toggleRole(role)} />
              <span>{userRoleLabels[role]}</span>
            </label>
          ))}
        </fieldset>

        <div className="permission-dual-list">
          <label className="coupon-field" htmlFor="permission-available">
            <span>Available Menu</span>
            <select
              id="permission-available"
              multiple
              size={8}
              value={availableChoice}
              onChange={(event) => setAvailableChoice(readChoices(event))}
              onDoubleClick={() => moveRight(false)}
            >
              {available.map((module) => (
                <option key={module.key} value={module.key}>
                  {module.name}
                </option>
              ))}
            </select>
          </label>
          <div className="permission-arrows">
            <button className="secondary-button" type="button" onClick={() => moveRight(false)} aria-label="Add selected menu">
              <ChevronRight size={16} />
            </button>
            <button className="secondary-button" type="button" onClick={() => moveRight(true)} aria-label="Add all menus">
              <ChevronsRight size={16} />
            </button>
            <button className="secondary-button" type="button" onClick={() => moveLeft(false)} aria-label="Remove selected menu">
              <ChevronLeft size={16} />
            </button>
            <button className="secondary-button" type="button" onClick={() => moveLeft(true)} aria-label="Remove all menus">
              <ChevronsLeft size={16} />
            </button>
          </div>
          <label className="coupon-field" htmlFor="permission-selected">
            <span>Selected Menu</span>
            <select
              id="permission-selected"
              multiple
              size={8}
              value={selectedChoice}
              onChange={(event) => setSelectedChoice(readChoices(event))}
              onDoubleClick={() => moveLeft(false)}
            >
              {selected.map((module) => (
                <option key={module.key} value={module.key}>
                  {module.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="coupon-form-footer">
          <div className="coupon-feedback" aria-live="polite">
            {actionError && <p className="form-error">{actionError}</p>}
            {!actionError && successMessage && <p className="form-success">{successMessage}</p>}
          </div>
          <div className="coupon-form-actions">
            <button className="secondary-button" type="button" onClick={resetForm} disabled={saving}>
              Clear
            </button>
            <button className="settings-primary-button" type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Submit'}
            </button>
          </div>
        </div>
      </form>

      <section className="coupon-list-section">
        <div className="coupon-list-heading">
          <div>
            <h3>User Permissions</h3>
            <p>{permissions.length} users</p>
          </div>
          <button className="refresh-button" type="button" onClick={() => void refresh()} disabled={loading}>
            Refresh
          </button>
        </div>

        {error && <p className="api-error" role="alert">{error}</p>}
        {loading && permissions.length === 0 ? (
          <p className="coupon-empty-state">Loading permissions…</p>
        ) : permissions.length === 0 ? (
          <div className="coupon-empty-state">
            <span className="coupon-empty-icon">
              <ShieldCheck size={20} />
            </span>
            <strong>No permissions assigned</strong>
            <span>Select a user above and assign modules.</span>
          </div>
        ) : (
          <div className="coupon-table-wrap">
            <table className="coupon-table">
              <thead>
                <tr>
                  <th scope="col">User Name</th>
                  <th scope="col">Counter</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {permissions.map((entry) => (
                  <tr key={entry.userId}>
                    <td className="coupon-table-name">{entry.userName}</td>
                    <td>{entry.roles.includes('COUNTER_USER') ? 'Yes' : 'No'}</td>
                    <td>
                      <div className="coupon-row-actions">
                        <button
                          className="table-action-button"
                          type="button"
                          onClick={() => {
                            setActionError('')
                            setSuccessMessage('')
                            loadUser(entry.userId)
                          }}
                          aria-label={`Edit permissions for ${entry.userName}`}
                          title="Edit permissions"
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          className="table-action-button"
                          type="button"
                          onClick={() => void handleDelete(entry)}
                          disabled={busyId === entry.userId}
                          aria-label={`Remove permissions for ${entry.userName}`}
                          title="Remove permissions"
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
