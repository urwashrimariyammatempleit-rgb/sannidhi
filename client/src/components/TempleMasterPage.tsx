'use client'

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import type { ComponentType } from 'react'
import { BankMaster } from '@/components/settings/BankMaster'
import { MemberMaster } from '@/components/settings/MemberMaster'
import { UserMaster } from '@/components/settings/UserMaster'
import { UserPermission } from '@/components/settings/UserPermission'

const templeMasterComponents: Record<string, ComponentType> = {
  'bank-master': BankMaster,
  'member-master': MemberMaster,
  'user-master': UserMaster,
  'user-permission': UserPermission,
}

export default function TempleMasterPage({ slug }: { slug: string }) {
  const MasterComponent = templeMasterComponents[slug]

  return (
    <main className="settings-page">
      <Link className="master-back-link" href="/settings?section=temple">
        <ArrowLeft size={15} aria-hidden="true" />
        Back to Settings
      </Link>
      <section className="settings-content master-page-content">
        {MasterComponent ? <MasterComponent /> : null}
      </section>
    </main>
  )
}
