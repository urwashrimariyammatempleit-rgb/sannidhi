'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import {
  ArrowLeft,
  BookOpenCheck,
  Building2,
  CalendarDays,
} from 'lucide-react'
import {
  sevaMasterOptions,
  settingsSections,
  templeMasterColumns,
} from '@/lib/settingsMasters'
import type { SettingsSectionId } from '@/lib/settingsMasters'
import { HallBookingSettings } from '@/components/settings/HallBookingSettings'

const sectionIcons = {
  seva: BookOpenCheck,
  temple: Building2,
  hall: CalendarDays,
} satisfies Record<SettingsSectionId, typeof BookOpenCheck>

export default function SettingsPage() {
  const searchParams = useSearchParams()
  const initialSection = settingsSections.some((section) => section.id === searchParams.get('section'))
    ? (searchParams.get('section') as SettingsSectionId)
    : 'seva'
  const [activeSection, setActiveSection] = useState<SettingsSectionId>(initialSection)
  const activeSectionInfo = settingsSections.find((section) => section.id === activeSection)
  const ActiveSectionIcon = activeSectionInfo ? sectionIcons[activeSectionInfo.id] : null

  return (
    <main className="settings-page">
      <Link className="back-link" href="/dashboard">
        <ArrowLeft size={16} aria-hidden="true" />
        Back to dashboard
      </Link>
      <div className="settings-intro">
        <span className="settings-eyebrow">TEMPLE OPERATIONS</span>
        <h1>Settings</h1>
        <p>Manage temple configuration and master records.</p>
      </div>

      <div className="settings-layout">
        <nav className="settings-sidebar" aria-label="Settings sections">
          <p className="settings-sidebar-title">SETTINGS MENU</p>
          {settingsSections.map((section) => {
            const Icon = sectionIcons[section.id]
            const active = section.id === activeSection

            return (
              <button
                key={section.id}
                className={`settings-nav-item${active ? ' settings-nav-item-active' : ''}`}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveSection(section.id)}
              >
                <Icon size={17} />
                <span>{section.label}</span>
              </button>
            )
          })}
        </nav>

        <section className="settings-content" aria-live="polite">
          {activeSection === 'seva' ? (
            <>
              <nav className="seva-master-nav" aria-label="Seva / Pooja masters">
                {sevaMasterOptions.map(({ slug, label, icon: Icon }) => (
                  <Link
                    key={slug}
                    className="master-option master-option-enabled seva-master-option"
                    href={`/settings/seva-master/${slug}`}
                  >
                    <span className="master-option-icon">
                      <Icon size={17} aria-hidden="true" />
                    </span>
                    <span className="master-option-label">{label}</span>
                  </Link>
                ))}
              </nav>
              <p className="settings-hint">Select a master to open its page.</p>
            </>
          ) : activeSection === 'temple' ? (
            <>
              <div className="settings-content-heading">
                <div>
                  <span className="settings-eyebrow">MASTER CONFIGURATION</span>
                  <h2>Temple Master</h2>
                  <p>Select a master to manage its records.</p>
                </div>
                <span className="master-count">
                  {templeMasterColumns.flat().filter((option) => option.slug).length} masters
                </span>
              </div>
              <div className="temple-master-grid">
                {templeMasterColumns.map((column, columnIndex) => (
                  <div className="temple-master-column" key={columnIndex}>
                    {column.map((option) => {
                      const Icon = option.icon
                      const isEnabled = Boolean(option.slug)

                      if (option.slug) {
                        return (
                          <Link
                            key={option.label}
                            className="master-option master-option-enabled seva-master-option"
                            href={`/settings/temple-master/${option.slug}`}
                          >
                            <span className="master-option-icon">
                              <Icon size={18} />
                            </span>
                            <span className="master-option-label">{option.label}</span>
                          </Link>
                        )
                      }

                      return (
                        <button
                          key={option.label}
                          className="master-option"
                          type="button"
                          disabled={!isEnabled}
                          title="Workflow details pending"
                        >
                          <span className="master-option-icon">
                            <Icon size={18} />
                          </span>
                          <span className="master-option-label">{option.label}</span>
                        </button>
                      )
                    })}
                  </div>
                ))}
              </div>
            </>
          ) : activeSection === 'hall' ? (
            <HallBookingSettings />
          ) : (
            <section className="settings-pending">
              <span className="settings-pending-icon">
                {ActiveSectionIcon && <ActiveSectionIcon size={22} />}
              </span>
              <span className="settings-eyebrow">SETTINGS SECTION</span>
              <h2>{activeSectionInfo?.label}</h2>
              <p>
                This section is ready for its reference screens and operating instructions.
                No settings or rules have been assumed.
              </p>
            </section>
          )}
        </section>
      </div>
    </main>
  )
}
