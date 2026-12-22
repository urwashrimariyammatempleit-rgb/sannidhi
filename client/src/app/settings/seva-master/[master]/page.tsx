import { notFound } from 'next/navigation'
import SevaMasterPage from '@/components/SevaMasterPage'
import { sevaMasterOptions } from '@/lib/settingsMasters'

export const dynamicParams = false

export function generateStaticParams() {
  return sevaMasterOptions.map((option) => ({ master: option.slug }))
}

export default async function SevaMasterRoute({
  params,
}: {
  params: Promise<{ master: string }>
}) {
  const { master } = await params
  if (!sevaMasterOptions.some((option) => option.slug === master)) notFound()
  return <SevaMasterPage slug={master} />
}
