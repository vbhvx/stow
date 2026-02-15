import type { Metadata } from 'next'
import Link from 'next/link'
import { EmptyState, PageHeader } from '@/components/ui/surface'
import { StatusBadge } from '@/components/ui/badge'
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/table'
import { requireWorkspace } from '@/lib/server/session'
import { formatDateTime, timeAgo } from '@/lib/utils'
import { listLinks } from '@/modules/links'
import { LinkCopy } from '@/app/app/storage/_components/link-copy'
import { RevokeLinkButton } from '@/app/app/storage/_components/object-forms'

export const metadata: Metadata = { title: 'Signed links' }

export default async function LinksPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams
  const { ctx } = await requireWorkspace('/app/links', 'link.read')
  const all = await listLinks(ctx)
  const links = show === 'all' ? all : all.filter((l) => l.status === 'active')
  return (
    <>
      <PageHeader title="Signed links" description="Every link that lets someone without an account open a file. Revoke one and it stops at once."
        actions={<Link href={show === 'all' ? '/app/links' : '/app/links?show=all'} className="text-sm font-medium underline underline-offset-2">{show === 'all' ? 'Show active only' : `Show all (${all.length})`}</Link>} />
      {links.length === 0 ? <EmptyState title={show === 'all' ? 'No links yet' : 'No active links'} description="Open an object in the explorer, choose the Links tab and make one. A link lasts from 10 seconds to 7 days." action={<Link href="/app/storage" className="text-sm font-medium underline underline-offset-2">Open storage</Link>} /> : (
        <Table aria-label="Signed links">
          <THead><tr><Th>Object</Th><Th>Status</Th><Th>Expires</Th><Th>Downloads</Th><Th><span className="sr-only">Actions</span></Th></tr></THead>
          <TBody>{links.map((l) => (
            <Tr key={l.id}>
              <Td label="Object"><Link href={`/app/storage/${l.bucketSlug}?obj=${l.objectId}&tab=links`} className="break-all font-medium underline-offset-2 hover:underline">{l.objectKey}</Link><span className="block text-[13px] text-muted">{l.bucketSlug}{l.label ? `, ${l.label}` : ''}</span></Td>
              <Td label="Status"><StatusBadge status={l.status} /></Td>
              <Td label="Expires" className="tnum"><time dateTime={l.expiresAt.toISOString()} title={formatDateTime(l.expiresAt)}>{timeAgo(l.expiresAt)}</time></Td>
              <Td label="Downloads" className="tnum">{l.downloadCount}{l.maxDownloads ? ` of ${l.maxDownloads}` : ''}</Td>
              <Td className="sm:text-right">{l.status === 'active' && <span className="flex flex-wrap gap-2 sm:justify-end"><LinkCopy id={l.id} /><RevokeLinkButton id={l.id} /></span>}</Td>
            </Tr>
          ))}</TBody>
        </Table>
      )}
    </>
  )
}
