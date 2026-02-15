import type { Metadata } from 'next'
import { StatusBadge, Badge } from '@/components/ui/badge'
import { EmptyState, PageHeader, SectionTitle, Surface } from '@/components/ui/surface'
import { requireWorkspace } from '@/lib/server/session'
import { timeAgo } from '@/lib/utils'
import { listDeliveries, listEndpoints, WEBHOOK_EVENTS } from '@/modules/webhooks'
import { CreateWebhookForm, EndpointActions } from './forms'

export const metadata: Metadata = { title: 'Webhooks' }

export default async function WebhooksPage() {
  const { ctx } = await requireWorkspace('/app/settings/webhooks', 'webhook.manage')
  const eps = await listEndpoints(ctx)
  const deliveries = await Promise.all(eps.map((e) => listDeliveries(ctx, e.id).then((d) => d.slice(0, 5))))
  return (
    <>
      <PageHeader title="Webhooks" description="Stow posts a signed JSON event to your URL when something happens. Failed deliveries retry after 1 minute, 5 minutes, 30 minutes, 2 hours, 12 hours and 24 hours." />
      {eps.length === 0 ? <EmptyState title="No endpoints" description="Add one below. Use Send test to see a delivery without uploading anything." /> : (
        <ul className="grid gap-4">
          {eps.map((e, i) => (
            <li key={e.id}>
              <Surface className="grid gap-4 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0"><p className="break-all font-mono text-sm font-medium text-ink">{e.url}</p><p className="mt-1 flex flex-wrap gap-1.5">{e.enabled ? <Badge tone="ok">On</Badge> : <Badge>Paused</Badge>}{e.events.map((ev) => <Badge key={ev}><span className="font-mono">{ev}</span></Badge>)}</p></div>
                  <EndpointActions id={e.id} enabled={e.enabled} />
                </div>
                <div>
                  <h3 className="mb-1.5 text-[13px] font-medium text-muted">Latest deliveries</h3>
                  {deliveries[i]!.length === 0 ? <p className="text-sm text-ink-2">None yet.</p> : (
                    <ul className="divide-y divide-line text-sm">{deliveries[i]!.map((d) => <li key={d.id} className="flex flex-wrap items-baseline justify-between gap-2 py-1.5"><span><span className="font-mono text-xs">{d.event}</span> <StatusBadge status={d.status} />{d.lastError && <span className="ml-2 text-[13px] text-deny">{d.lastError}</span>}</span><time className="tnum text-[13px] text-muted" dateTime={d.createdAt.toISOString()}>{timeAgo(d.createdAt)}, {d.attempts} attempt{d.attempts === 1 ? '' : 's'}</time></li>)}</ul>
                  )}
                </div>
              </Surface>
            </li>
          ))}
        </ul>
      )}
      <section className="mt-10"><SectionTitle title="Add an endpoint" description="Verify each request: Stow-Signature is t=<unix time>,v1=<HMAC-SHA256 of 't.body' with your secret>." /><CreateWebhookForm events={WEBHOOK_EVENTS} /></section>
    </>
  )
}
