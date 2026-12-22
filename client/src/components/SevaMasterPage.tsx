'use client'

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import type { ComponentType } from 'react'
import { CouponsMaster } from '@/components/settings/CouponsMaster'
import { DeityMaster } from '@/components/settings/DeityMaster'
import { DonationTypeMaster } from '@/components/settings/DonationTypeMaster'
import { MiscellaneousReceiptMaster } from '@/components/settings/MiscellaneousReceiptMaster'
import { NityaSevaMaster } from '@/components/settings/NityaSevaMaster'
import { SalesMaster } from '@/components/settings/SalesMaster'
import { ShashwathaSevaMaster } from '@/components/settings/ShashwathaSevaMaster'

const sevaMasterComponents: Record<string, ComponentType> = {
  'deity-master': DeityMaster,
  'nitya-seva-master': NityaSevaMaster,
  'shashwatha-seva-master': ShashwathaSevaMaster,
  'miscellaneous-receipt-master': MiscellaneousReceiptMaster,
  'donation-type-master': DonationTypeMaster,
  'coupons-master': CouponsMaster,
  'sales-master': SalesMaster,
}

export default function SevaMasterPage({ slug }: { slug: string }) {
  const MasterComponent = sevaMasterComponents[slug]

  return (
    <main className="settings-page">
      <Link className="master-back-link" href="/settings?section=seva">
        <ArrowLeft size={15} aria-hidden="true" />
        Back to Settings
      </Link>
      <section className="settings-content master-page-content">
        {MasterComponent ? <MasterComponent /> : null}
      </section>
    </main>
  )
}
