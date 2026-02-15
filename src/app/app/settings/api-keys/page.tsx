import type { Metadata } from 'next'
import { Badge, StatusBadge } from '@/components/ui/badge'
import { EmptyState, Notice, PageHeader, SectionTitle } from '@/components/ui/surface'
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/table'
import { requireWorkspace } from '@/lib/server/session'
import { formatDate, timeAgo } from '@/lib/utils'
import { listKeys } from '@/modules/apikeys'
import { listBuckets } from '@/modules/buckets'
import { CreateKeyForm, RevokeKey } from './forms'

export const metadata: Metadata = { title: 'API keys' }

export default async function ApiKeysPage() {
  const { ctx, user } = await requireWorkspace('/app/settings/api-keys', 'apikey.manage')
  const [keys, buckets] = await Promise.all([listKeys(ctx), listBuckets(ctx)])
  const name = new Map(buckets.map((b) => [b.id, b.slug]))
  return (
    <>
      <PageHeader title="API keys" description="Keys let your own code call the REST API for this workspace. Send one as Authorization: Bearer. Only a hash is stored, so a lost key cannot be recovered, only replaced." />
      {!user.emailVerified && <div className="mb-6"><Notice tone="warn" title="Verify your email to create keys">Keys and signed links need a verified address.</Notice></div>}
      {keys.length === 0 ? <EmptyState title="No keys yet" description="Create one below, then try the quick start in the documentation." /> : (
        <Table aria-label="API keys">
          <THead><tr><Th>Key</Th><Th>Permission</Th><Th>Buckets</Th><Th>Last used</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th></tr></THead>
          <TBody>{keys.map((k) => (
            <Tr key={k.id}>
              <Td label="Key"><span className="font-medium text-ink">{k.name}</span><span className="block font-mono text-xs text-muted">{k.prefix}_…</span></Td>
              <Td label="Permission"><Badge className="capitalize">{k.permission}</Badge></Td>
              <Td label="Buckets" className="text-ink-2">{k.bucketIds ? k.bucketIds.map((id) => name.get(id) ?? 'deleted bucket').join(', ') : 'All buckets'}</Td>
              <Td label="Last used" className="tnum text-ink-2">{k.lastUsedAt ? timeAgo(k.lastUsedAt) : 'Never'}{k.expiresAt && <span className="block text-[13px] text-muted">expires {formatDate(k.expiresAt)}</span>}</Td>
              <Td label="Status"><StatusBadge status={k.status} /></Td>
              <Td className="sm:text-right">{k.status === 'active' && <RevokeKey id={k.id} name={k.name} />}</Td>
            </Tr>
          ))}</TBody>
        </Table>
      )}
      <section className="mt-10"><SectionTitle title="Create a key" /><CreateKeyForm buckets={buckets.map((b) => ({ id: b.id, slug: b.slug }))} /></section>
    </>
  )
}
