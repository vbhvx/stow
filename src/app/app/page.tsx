import type { Metadata } from 'next'
import Link from 'next/link'
import { buttonClass } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { EmptyState, Notice, PageHeader, SectionTitle, Surface } from '@/components/ui/surface'
import { UsageMeter } from '@/components/ui/meter'
import { requireWorkspace } from '@/lib/server/session'
import { formatDateTime, formatNumber, timeAgo } from '@/lib/utils'
import { can } from '@/modules/workspaces/rbac'
import { getUsage, meters } from '@/modules/usage'
import { PLANS, formatBytes } from '@/modules/plans'
import { listLinks } from '@/modules/links'
import { expiringSoon } from '@/modules/objects'
import { listAudit } from '@/modules/audit'
import { ChecklistList } from '@/app/_components/checklist-list'
import { auditLabel } from '@/app/_lib/labels'
import { devMailAvailable, loadChecklist } from '@/app/_lib/checklist'

export const metadata: Metadata = { title: 'Dashboard' }

const NOTES: Record<string, string> = { storage: 'Hard limit', objects: 'Hard limit', egress: 'Counted per month', api_calls: 'Counted per month' }

export default async function DashboardPage() {
  const { user, ctx } = await requireWorkspace('/app')
  const [usage, links, expiring, activity, checklist] = await Promise.all([
    getUsage(ctx.workspaceId, ctx.plan, ctx.limitsOverride),
    can(ctx, 'link.read') ? listLinks(ctx, { status: 'active' }) : Promise.resolve([]),
    can(ctx, 'object.read') ? expiringSoon(ctx) : Promise.resolve([]),
    can(ctx, 'audit.read') ? listAudit(ctx.workspaceId, { limit: 8 }) : Promise.resolve({ rows: [], next: null }),
    loadChecklist(user, ctx),
  ])
  const chosen = user.preferences.chosenPlan
  return (
    <>
      <PageHeader title={ctx.name} description={<>Plan <Badge tone="accent">{PLANS[ctx.plan].name}</Badge> <span className="ml-1">Usage resets on the first of each month for egress and API calls.</span></>}
        actions={
          <>
            {can(ctx, 'object.write') && <Link href="/app/uploads" className={buttonClass('primary', 'md')}>Upload</Link>}
            {can(ctx, 'bucket.manage') && <Link href="/app/storage?new=1" className={buttonClass('secondary', 'md')}>New bucket</Link>}
            {can(ctx, 'link.create') && <Link href="/app/links" className={buttonClass('secondary', 'md')}>Create link</Link>}
            {can(ctx, 'apikey.manage') && <Link href="/app/settings/api-keys" className={buttonClass('secondary', 'md')}>Create API key</Link>}
          </>
        } />

      {chosen && chosen !== 'free' && ctx.plan === 'free' && can(ctx, 'billing.manage') && (
        <div className="mb-6"><Notice tone="accent" title={`You picked the ${PLANS[chosen].name} plan`} action={<Link href="/app/settings/subscription" className={buttonClass('primary', 'sm')}>Choose plan</Link>}>Add a simulated card and switch whenever you like. No money moves.</Notice></div>
      )}

      <section aria-labelledby="usage-h" className="mb-10">
        <SectionTitle title="Usage against your plan" actions={<Link href="/app/analytics" className="text-sm font-medium text-ink underline underline-offset-2">Analytics</Link>} />
        <Surface className="grid gap-6 p-5 sm:grid-cols-2">
          <h2 id="usage-h" className="sr-only">Usage</h2>
          {meters(usage).map((m) => (
            <UsageMeter key={m.metric} label={m.label} used={m.used} limit={m.limit} state={m.state} note={NOTES[m.metric]} format={m.unit === 'bytes' ? formatBytes : formatNumber} />
          ))}
        </Surface>
      </section>

      <div className="grid gap-10 lg:grid-cols-[1.2fr_1fr]">
        <div className="grid content-start gap-10">
          {!checklist.allDone && (
            <section>
              <SectionTitle title="Get started" description={`${checklist.done} of ${checklist.total} done`} />
              <Surface className="p-5"><ChecklistList list={checklist} devMail={devMailAvailable()} unverified={!user.emailVerified} /></Surface>
            </section>
          )}
          <section>
            <SectionTitle title="Recent activity" actions={can(ctx, 'audit.read') ? <Link href="/app/audit" className="text-sm font-medium text-ink underline underline-offset-2">Audit log</Link> : undefined} />
            {!can(ctx, 'audit.read') ? <p className="text-sm text-ink-2">Activity is visible to admins and owners.</p> : activity.rows.length === 0 ? <EmptyState title="Nothing yet" description="Uploads, deletes, policy changes and link openings appear here." /> : (
              <Surface>
                <ul className="divide-y divide-line">
                  {activity.rows.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-3 text-sm">
                      <span className="min-w-0 text-ink">{auditLabel(a.action)}{typeof a.detail?.key === 'string' && <span className="ml-2 break-all font-mono text-xs text-ink-2">{String(a.detail.key)}</span>}</span>
                      <time className="tnum shrink-0 text-[13px] text-muted" dateTime={new Date(a.at).toISOString()} title={formatDateTime(a.at)}>{timeAgo(a.at)}</time>
                    </li>
                  ))}
                </ul>
              </Surface>
            )}
          </section>
        </div>

        <div className="grid content-start gap-10">
          <section>
            <SectionTitle title="Active signed links" actions={<Link href="/app/links" className="text-sm font-medium text-ink underline underline-offset-2">All links</Link>} />
            <Surface className="p-5">
              <p className="tnum text-3xl font-semibold tracking-tight text-ink">{formatNumber(links.length)}</p>
              <p className="mt-1 text-sm text-ink-2">{links.length === 0 ? 'No link is open right now.' : `Next to end: ${links.slice().sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())[0]!.objectKey}, ${timeAgo(links.slice().sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())[0]!.expiresAt)}.`}</p>
            </Surface>
          </section>
          <section>
            <SectionTitle title="Expiring soon" description="Objects that will be deleted within three days." />
            {expiring.length === 0 ? <p className="text-sm text-ink-2">Nothing is due to expire in the next three days.</p> : (
              <Surface>
                <ul className="divide-y divide-line">
                  {expiring.map((o) => (
                    <li key={o.id} className="flex items-baseline justify-between gap-3 px-4 py-3 text-sm">
                      <Link href={`/app/storage/${o.bucketSlug}?obj=${o.id}`} className="min-w-0 break-all font-medium text-ink underline-offset-2 hover:underline">{o.key}</Link>
                      <time className="tnum shrink-0 text-[13px] text-muted" dateTime={o.expiresAt!.toISOString()}>{timeAgo(o.expiresAt!)}</time>
                    </li>
                  ))}
                </ul>
              </Surface>
            )}
          </section>
        </div>
      </div>
    </>
  )
}
