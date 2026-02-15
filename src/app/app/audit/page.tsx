import type { Metadata } from 'next'
import Link from 'next/link'
import { buttonClass } from '@/components/ui/button'
import { EmptyState, PageHeader } from '@/components/ui/surface'
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/table'
import { requireWorkspace } from '@/lib/server/session'
import { formatDateTime } from '@/lib/utils'
import { listAudit } from '@/modules/audit'
import { AUDIT_FILTERS, auditLabel } from '@/app/_lib/labels'

export const metadata: Metadata = { title: 'Audit log' }

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ action?: string; ip?: string; before?: string; resource?: string }> }) {
  const sp = await searchParams
  const { ctx } = await requireWorkspace('/app/audit', 'audit.read')
  const r = await listAudit(ctx.workspaceId, { action: sp.action || undefined, ip: sp.ip || undefined, before: sp.before, resourceId: sp.resource || undefined, limit: 50 })
  const q = (extra: Record<string, string | undefined>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries({ action: sp.action, ip: sp.ip, resource: sp.resource, ...extra })) if (v) p.set(k, v); const s = p.toString(); return `/app/audit${s ? `?${s}` : ''}` }
  return (
    <>
      <PageHeader title="Audit log" description="Uploads, deletes, policy changes and every time a signed link was opened, newest first. Secrets and tokens are never recorded." />
      <form className="mb-5 flex flex-wrap items-end gap-3" action="/app/audit">
        <label className="grid gap-1 text-sm font-medium text-ink">What<select name="action" defaultValue={sp.action ?? ''} className="h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm font-normal">{AUDIT_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}{sp.action && !AUDIT_FILTERS.some((f) => f.value === sp.action) && <option value={sp.action}>{sp.action}</option>}</select></label>
        <label className="grid gap-1 text-sm font-medium text-ink">From IP address<input name="ip" defaultValue={sp.ip} placeholder="203.0.113.7" className="h-10 w-44 rounded-lg border border-line-strong bg-surface px-3 text-sm font-normal" /></label>
        <button type="submit" className={buttonClass('secondary', 'md')}>Filter</button>
        {(sp.action || sp.ip || sp.resource) && <Link href="/app/audit" className="pb-2 text-sm underline underline-offset-2">Clear</Link>}
      </form>
      {r.rows.length === 0 ? <EmptyState title="No events match" description="Try clearing the filters." /> : (
        <Table aria-label="Audit events">
          <THead><tr><Th>When (UTC)</Th><Th>Event</Th><Th>Who</Th><Th>Details</Th><Th>From</Th></tr></THead>
          <TBody>{r.rows.map((a) => (
            <Tr key={a.id}>
              <Td label="When" className="tnum whitespace-nowrap text-ink-2"><time dateTime={a.at.toISOString()}>{formatDateTime(a.at)}</time></Td>
              <Td label="Event" className="font-medium text-ink">{auditLabel(a.action)}</Td>
              <Td label="Who" className="text-ink-2">{a.actorName ?? (a.actorType === 'system' ? 'Stow' : a.actorType === 'link' ? 'Signed link' : a.actorType === 'api_key' ? `Key ${a.actorId?.slice(-6) ?? ''}` : a.actorId ?? 'Unknown')}</Td>
              <Td label="Details" className="max-w-xs break-all text-[13px] text-ink-2">{a.resourceId ? <Link className="underline-offset-2 hover:underline" href={q({ resource: a.resourceId })}>{a.resourceType} {a.resourceId.slice(0, 12)}</Link> : null}{a.detail && typeof a.detail.key === 'string' ? <span className="ml-2 font-mono text-xs">{String(a.detail.key)}</span> : null}{a.detail && typeof a.detail.result === 'string' ? <span className="ml-2">{String(a.detail.result).replace('_', ' ')}</span> : null}</Td>
              <Td label="From" className="tnum text-ink-2">{a.ip ?? ''}</Td>
            </Tr>
          ))}</TBody>
        </Table>
      )}
      {r.next && <div className="mt-4"><Link href={q({ before: r.next })} className={buttonClass('secondary', 'md')}>Older events</Link></div>}
    </>
  )
}
