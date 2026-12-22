'use client'

import { useAuth } from '@/components/AuthProvider'
import { userRoleLabels } from '@/types/user'

export default function CashReceiverSignature({
  includeDesignation = false,
}: {
  includeDesignation?: boolean
}) {
  const { user } = useAuth()
  const staffName = user?.name ?? ''
  const designation = user?.roles.map((role) => userRoleLabels[role]).join(', ') || 'Staff'

  return (
    <footer className="cash-receiver-signature">
      <div>
        <span>Cash Receiver&apos;s Signature</span>
        <strong>{staffName}</strong>
        {includeDesignation && <small>{designation}</small>}
      </div>
    </footer>
  )
}
