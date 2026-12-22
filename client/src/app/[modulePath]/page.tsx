import { notFound } from 'next/navigation'
import DonationBooking from '@/components/DonationBooking'
import ModuleWorkspace from '@/components/ModuleWorkspace'
import MiscellaneousReceiptBooking from '@/components/MiscellaneousReceiptBooking'
import NityaSevaBooking from '@/components/NityaSevaBooking'
import { workspaceModules } from '@/lib/modules'
import HallBooking from '@/components/HallBooking'

export const dynamicParams = false

export function generateStaticParams() {
  return workspaceModules.map((module) => ({ modulePath: module.path.slice(1) }))
}

export default async function ModulePage({
  params,
}: {
  params: Promise<{ modulePath: string }>
}) {
  const { modulePath } = await params
  const selectedModule = workspaceModules.find((item) => item.path === `/${modulePath}`)

  if (!selectedModule) notFound()

  if (selectedModule.path === '/nitya-seva') return <NityaSevaBooking />
  if (selectedModule.path === '/shashwat-seva') {
    return <NityaSevaBooking moduleType="shashwatha" />
  }
  if (selectedModule.path === '/donation') return <DonationBooking />
  if (selectedModule.path === '/miscellaneous-receipts') return <MiscellaneousReceiptBooking />
  if (selectedModule.path === '/hall-booking') return <HallBooking />
  return <ModuleWorkspace module={selectedModule} />
}
