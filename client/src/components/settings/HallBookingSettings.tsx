'use client'

import Link from 'next/link'
import { Building2, Layers3, ReceiptIndianRupee } from 'lucide-react'

const masters = [
  {
    slug: 'floor-master',
    label: 'Floor Master',
    description: 'Create and manage available floors.',
    icon: Layers3,
  },
  {
    slug: 'hall-master',
    label: 'Hall Master',
    description: 'Configure halls and assign their floors.',
    icon: Building2,
  },
  {
    slug: 'hall-charges',
    label: 'Hall Charges',
    description: 'Configure charge types and amounts for each hall.',
    icon: ReceiptIndianRupee,
  },
] as const

export function HallBookingSettings() {
  return (
    <section className="settings-content master-page-content hall-booking-settings">
      <div className="settings-content-heading">
        <div>
          <span className="settings-eyebrow">HALL BOOKING SETTINGS</span>
          <h2>Hall Configuration</h2>
          <p>Manage floors, halls and hall booking charges.</p>
        </div>
      </div>
      <div className="hall-settings-card-grid">
        {masters.map(({ slug, label, description, icon: Icon }) => (
          <Link
            key={slug}
            className="hall-settings-card"
            href={`/settings/hall-settings/${slug}`}
          >
            <span className="hall-settings-card-icon"><Icon size={22} /></span>
            <span>
              <strong>{label}</strong>
              <small>{description}</small>
            </span>
          </Link>
        ))}
      </div>
    </section>
  )
}
