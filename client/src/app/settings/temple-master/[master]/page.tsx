import { notFound } from 'next/navigation'
import TempleMasterPage from '@/components/TempleMasterPage'
import { templeMasterColumns } from '@/lib/settingsMasters'

export const dynamicParams = false

const slugs = templeMasterColumns.flat().flatMap((option) => (option.slug ? [option.slug] : []))

export function generateStaticParams() {
  return slugs.map((master) => ({ master }))
}

export default async function TempleMasterRoute({
  params,
}: {
  params: Promise<{ master: string }>
}) {
  const { master } = await params
  if (!slugs.includes(master)) notFound()
  return <TempleMasterPage slug={master} />
}
