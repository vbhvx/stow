import type { Metadata } from 'next'
import { Explorer, type ExplorerSearch } from '../_components/explorer'

export const metadata: Metadata = { title: 'Bucket' }

export default async function BucketPage({ params, searchParams }: { params: Promise<{ bucket: string }>; searchParams: Promise<ExplorerSearch> }) {
  const { bucket } = await params
  return <Explorer bucketSlug={bucket} prefixParts={[]} search={await searchParams} />
}
