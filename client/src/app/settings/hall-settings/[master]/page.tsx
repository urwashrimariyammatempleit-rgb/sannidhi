import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import {
  HallSettingsMasters,
  type HallSettingsMasterKind,
} from '@/components/settings/HallSettingsMasters'

const kinds: HallSettingsMasterKind[] = [
  'floor-master',
  'hall-master',
  'hall-charges',
]

export const dynamicParams = false

export function generateStaticParams() {
  return kinds.map((master) => ({ master }))
}

export default async function HallSettingsRoute({
  params,
}: {
  params: Promise<{ master: string }>
}) {
  const { master } = await params
  if (!kinds.includes(master as HallSettingsMasterKind)) notFound()
  return (
    <main className="settings-page">
      <Link className="master-back-link" href="/settings?section=hall">
        <ArrowLeft size={15} aria-hidden="true" />
        Back to Hall Booking Settings
      </Link>
      <HallSettingsMasters kind={master as HallSettingsMasterKind} />
    </main>
  )
}
