import type { Metadata } from 'next'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { EmptyState, PageHeader, Surface } from '@/components/ui/surface'
import { requireWorkspace } from '@/lib/server/session'
import { formatDate, formatNumber } from '@/lib/utils'
import { listBuckets } from '@/modules/buckets'
import { formatBytes } from '@/modules/plans'
import { can } from '@/modules/workspaces/rbac'
import { NewBucket } from './_components/new-bucket'

export const metadata: Metadata = { title: 'Storage' }

export default async function StoragePage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const sp = await searchParams
  const { ctx } = await requireWorkspace('/app/storage', 'bucket.read')
  const buckets = await listBuckets(ctx)
  return (
    <>
      <PageHeader title="Storage" description="Buckets hold objects. Open one to browse folders, search, upload and share." actions={<NewBucket canCreate={can(ctx, 'bucket.manage')} initiallyOpen={sp.new === '1'} />} />
      {buckets.length === 0 ? (
        <EmptyState title="No buckets yet" description="Create a bucket, then drop files into it. Buckets are private until you say otherwise." />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {buckets.map((b) => (
            <li key={b.id}>
              <Link href={`/app/storage/${b.slug}`} className="block h-full rounded-xl border border-line bg-surface p-5 transition-colors hover:bg-surface-2/60">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="min-w-0 break-all font-mono text-[15px] font-semibold text-ink">{b.slug}</h2>
                  <Badge tone={b.visibility === 'private' ? 'neutral' : 'warn'}>{b.visibility === 'private' ? 'Private' : 'Public read'}</Badge>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div><dt className="text-[13px] text-muted">Objects</dt><dd className="tnum font-medium text-ink">{formatNumber(b.objectCount)}</dd></div>
                  <div><dt className="text-[13px] text-muted">Size</dt><dd className="tnum font-medium text-ink">{formatBytes(b.totalBytes)}</dd></div>
                </dl>
                <p className="mt-4 text-[13px] text-muted">Created {formatDate(b.createdAt)}{b.defaultTtlSeconds ? `, objects expire after ${Math.round(b.defaultTtlSeconds / 86400 * 10) / 10} days` : ''}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {buckets.length > 0 && <Surface className="mt-8 p-5 text-sm text-ink-2">Objects are stored under opaque ids, not their names, so renaming or odd characters in a key never touch the stored bytes.</Surface>}
    </>
  )
}
