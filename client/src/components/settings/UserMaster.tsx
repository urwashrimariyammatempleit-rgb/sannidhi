'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Edit3, Eye, EyeOff, Plus, Trash2, UserRound, X } from 'lucide-react'
import { createUser, deleteUser, getUsers, updateUser } from '@/services/auth'
import { userRoleLabels } from '@/types/user'
import type { StaffUser } from '@/types/user'

const passwordHint = 'Minimum 6 characters with at least one number and one special character.'

function validatePassword(password: string): string {
  if (password.length < 6) return 'Password must be at least 6 characters.'
  if (!/[0-9]/.test(password)) return 'Password must contain a number.'
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password must contain a special character.'
  return ''
}

export function UserMaster() {
  const [users, setUsers] = useState<StaffUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const refresh = useCallback(async () => {
    try {
      setUsers(await getUsers())
      setError('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load users.')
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
    setMobile('')
    setUsername('')
    setPassword('')
    setShowPassword(false)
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

  function beginEdit(user: StaffUser) {
    setEditingId(user.id)
    setName(user.name)
    setMobile(user.mobile)
    setUsername(user.username)
    setPassword('')
    setShowPassword(false)
    setActionError('')
    setSuccessMessage('')
    setShowForm(true)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setActionError('')
    setSuccessMessage('')

    if (!name.trim() || !username.trim()) {
      setActionError('Name and Username are required.')
      return
    }
    if (mobile.trim() && !/^[0-9]{10}$/.test(mobile.trim())) {
      setActionError('Mobile Number must be exactly 10 digits.')
      return
    }
    if (!editingId || password) {
      const passwordError = validatePassword(password)
      if (passwordError) {
        setActionError(passwordError)
        return
      }
    }

    const payload = {
      name: name.trim(),
      mobile: mobile.trim(),
      username: username.trim(),
      ...(password ? { password } : {}),
    }

    setSaving(true)
    try {
      if (editingId) {
        await updateUser(editingId, payload)
        setSuccessMessage('User updated.')
      } else {
        await createUser({ ...payload, password })
        setSuccessMessage('User created.')
      }
      closeForm()
      await refresh()
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : 'Unable to save this user.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(user: StaffUser) {
    if (!window.confirm(`Delete user "${user.name}" (${user.username})?`)) return
    setActionError('')
    setSuccessMessage('')
    setBusyId(user.id)
    try {
      await deleteUser(user.id)
      if (editingId === user.id) closeForm()
      setSuccessMessage('User deleted.')
      await refresh()
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : 'Unable to delete this user.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="coupons-master">
      <div className="settings-content-heading coupon-master-heading">
        <div>
          <span className="settings-eyebrow">TEMPLE MASTER</span>
          <h2>User Master</h2>
          <p>Create login accounts for temple staff.</p>
        </div>
        <div className="coupon-master-actions">
          <button
            className="settings-primary-button"
            type="button"
            onClick={toggleForm}
            aria-expanded={showForm}
            aria-label={showForm ? 'Close user form' : 'Add new user'}
            title={showForm ? 'Close' : 'Add new user'}
          >
            {showForm ? <X size={18} /> : <Plus size={18} />}
          </button>
        </div>
      </div>

      {showForm && (
        <form className="coupon-form" onSubmit={handleSubmit} autoComplete="off">
          <div className="coupon-form-title">
            <span className="coupon-form-icon">
              {editingId ? <Edit3 size={17} /> : <Plus size={18} />}
            </span>
            <div>
              <h3>{editingId ? 'Edit user' : 'Add new user'}</h3>
              <p>{editingId ? 'Leave Password blank to keep the current password.' : passwordHint}</p>
            </div>
          </div>

          <div className="coupon-form-fields">
            <label className="coupon-field" htmlFor="user-name">
              <span>Name *</span>
              <input
                id="user-name"
                type="text"
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </label>
            <label className="coupon-field" htmlFor="user-mobile">
              <span>Mobile Number</span>
              <input
                id="user-mobile"
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={mobile}
                onChange={(event) => setMobile(event.target.value.replace(/\D/g, ''))}
              />
            </label>
            <label className="coupon-field" htmlFor="user-username">
              <span>Username *</span>
              <input
                id="user-username"
                type="text"
                autoComplete="off"
                maxLength={40}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                required
              />
            </label>
            <label className="coupon-field" htmlFor="user-password">
              <span>Password {editingId ? '' : '*'}</span>
              <span className="password-input">
                <input
                  id="user-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  maxLength={128}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required={!editingId}
                />
                <button
                  className="password-toggle"
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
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
                {saving ? 'Saving…' : editingId ? 'Update' : 'Submit'}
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
            <h3>Users</h3>
            <p>{users.length} users</p>
          </div>
          <button className="refresh-button" type="button" onClick={() => void refresh()} disabled={loading}>
            Refresh
          </button>
        </div>

        {error && <p className="api-error" role="alert">{error}</p>}
        {loading && users.length === 0 ? (
          <p className="coupon-empty-state">Loading users…</p>
        ) : users.length === 0 ? (
          <div className="coupon-empty-state">
            <span className="coupon-empty-icon">
              <UserRound size={20} />
            </span>
            <strong>No users yet</strong>
            <span>Use the + button to add a staff account.</span>
          </div>
        ) : (
          <div className="coupon-table-wrap">
            <table className="coupon-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Username</th>
                  <th scope="col">User Type</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <td className="coupon-table-name">{user.name}</td>
                    <td>{user.username}</td>
                    <td>
                      {user.roles.length > 0
                        ? user.roles.map((role) => userRoleLabels[role]).join(', ')
                        : 'Not assigned'}
                    </td>
                    <td>
                      <div className="coupon-row-actions">
                        <button
                          className="table-action-button"
                          type="button"
                          onClick={() => beginEdit(user)}
                          aria-label={`Edit ${user.name}`}
                          title="Edit user"
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          className="table-action-button"
                          type="button"
                          onClick={() => void handleDelete(user)}
                          disabled={busyId === user.id}
                          aria-label={`Delete ${user.name}`}
                          title="Delete user"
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
