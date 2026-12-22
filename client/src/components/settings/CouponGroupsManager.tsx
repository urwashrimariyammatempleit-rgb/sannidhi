'use client'

import { useState, type FormEvent } from 'react'
import { Edit3, Trash2 } from 'lucide-react'
import {
  createCouponGroup,
  deleteCouponGroup,
  updateCouponGroup,
} from '@/services/coupons'
import type { CouponGroup } from '@/types/coupon'

type CouponGroupsManagerProps = {
  groups: CouponGroup[]
  onGroupsChange: (groups: CouponGroup[]) => void
}

export function CouponGroupsManager({
  groups,
  onGroupsChange,
}: CouponGroupsManagerProps) {
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null)
  const [groupName, setGroupName] = useState('')
  const [saving, setSaving] = useState(false)
  const [deletingGroupId, setDeletingGroupId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  function resetForm() {
    setEditingGroupId(null)
    setGroupName('')
  }

  function editGroup(group: CouponGroup) {
    setEditingGroupId(group.id)
    setGroupName(group.name)
    setError('')
    setSuccess('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = groupName.trim()
    if (!name) {
      setError('Enter a group name.')
      return
    }

    setError('')
    setSuccess('')
    setSaving(true)
    try {
      const group = editingGroupId
        ? await updateCouponGroup(editingGroupId, { name })
        : await createCouponGroup({ name })
      onGroupsChange(
        editingGroupId
          ? groups.map((item) => (item.id === group.id ? group : item))
          : [...groups, group],
      )
      setSuccess(editingGroupId ? 'Group updated.' : 'Group created.')
      resetForm()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to save this group.')
    } finally {
      setSaving(false)
    }
  }

  async function removeGroup(group: CouponGroup) {
    setError('')
    setSuccess('')
    setDeletingGroupId(group.id)
    try {
      await deleteCouponGroup(group.id)
      onGroupsChange(groups.filter((item) => item.id !== group.id))
      if (editingGroupId === group.id) resetForm()
      setSuccess('Group deleted.')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to delete this group.')
    } finally {
      setDeletingGroupId(null)
    }
  }

  return (
    <section className="coupon-groups-manager" aria-labelledby="coupon-groups-heading">
      <div className="coupon-groups-heading">
        <div>
          <h3 id="coupon-groups-heading">Coupon Groups</h3>
          <p>Create groups to organize coupons in the billing screen.</p>
        </div>
        <span>{groups.length} groups</span>
      </div>

      <form className="coupon-group-form" onSubmit={handleSubmit}>
        <label className="coupon-field" htmlFor="coupon-group-name">
          <span>Group name</span>
          <input
            id="coupon-group-name"
            type="text"
            autoComplete="off"
            maxLength={120}
            value={groupName}
            onChange={(event) => setGroupName(event.target.value)}
            required
          />
        </label>
        <div className="coupon-group-form-actions">
          {editingGroupId && (
            <button
              className="secondary-button"
              type="button"
              onClick={resetForm}
              disabled={saving}
            >
              Cancel
            </button>
          )}
          <button className="settings-primary-button" type="submit" disabled={saving}>
            {saving ? 'Saving…' : editingGroupId ? 'Save Group' : 'Add Group'}
          </button>
        </div>
      </form>

      <div className="coupon-group-feedback" aria-live="polite">
        {error && <p className="form-error" role="alert">{error}</p>}
        {!error && success && <p className="form-success">{success}</p>}
      </div>

      {groups.length === 0 ? (
        <p className="coupon-groups-empty">
          No coupon groups yet. Create a group to add coupons.
        </p>
      ) : (
        <ul className="coupon-group-list">
          {groups.map((group) => (
            <li className="coupon-group-row" key={group.id}>
              <span>{group.name}</span>
              <div className="coupon-row-actions">
                <button
                  className="table-action-button"
                  type="button"
                  onClick={() => editGroup(group)}
                  aria-label={`Edit group ${group.name}`}
                  title="Edit group"
                >
                  <Edit3 size={15} />
                </button>
                <button
                  className="table-action-button delete-group-action"
                  type="button"
                  onClick={() => void removeGroup(group)}
                  disabled={deletingGroupId === group.id}
                  aria-label={`Delete group ${group.name}`}
                  title="Delete group"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
