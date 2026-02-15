import type { Metadata } from 'next'
import { Explorer, type ExplorerSearch } from '../../_components/explorer'

export const metadata: Metadata = { title: 'Folder' }

export default async function PrefixPage({ params, searchParams }: { params: Promise<{ bucket: string; prefix: string[] }>; searchParams: Promise<ExplorerSearch> }) {
  const { bucket, prefix } = await params
  return <Explorer bucketSlug={bucket} prefixParts={prefix} search={await searchParams} />
}
