import type { Metadata } from 'next'
import { Badge } from '@/components/ui/badge'
import { Notice, PageHeader, Surface } from '@/components/ui/surface'
import { requireWorkspace } from '@/lib/server/session'
import { formatDate, formatMoney, formatNumber } from '@/lib/utils'
import { getBilling } from '@/modules/billing'
import { PLAN_ORDER, PLANS, formatBytes, planRank } from '@/modules/plans'
import { Cancel, PlanButton, Resume } from './forms'

export const metadata: Metadata = { title: 'Subscription' }

export default async function SubscriptionPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const sp = await searchParams
  const { ctx } = await requireWorkspace('/app/settings/subscription', 'billing.manage')
  const b = await getBilling(ctx)
  const s = b.subscription
  return (
    <>
      <PageHeader title="Subscription" description="Plans differ by usage limits only. Every feature is on every plan." />
      <div className="mb-6"><Notice tone="accent" title="Simulated billing">Switching plans records an invoice and changes your limits. No money moves.</Notice></div>
      {(s.cancelAtPeriodEnd || s.pendingPlan) && <div className="mb-6"><Notice tone="warn" title={s.pendingPlan ? `Changes to ${PLANS[s.pendingPlan].name} on ${formatDate(s.periodEnd)}` : 'Ends at the close of the period'} action={<Resume />}>You keep {PLANS[s.plan].name} until then.</Notice></div>}
      <ul className="grid gap-4 lg:grid-cols-3">
        {PLAN_ORDER.map((k) => {
          const p = PLANS[k], l = p.limits, current = k === s.plan
          return (
            <li key={k}>
              <Surface className={`grid h-full content-between gap-5 p-5 ${sp.plan === k && !current ? 'ring-2 ring-accent' : ''}`}>
                <div>
                  <div className="flex items-center justify-between"><h2 className="text-lg font-semibold text-ink">{p.name}</h2>{current && <Badge tone="accent">Current</Badge>}</div>
                  <p className="mt-1 text-2xl font-semibold tracking-tight text-ink">{formatMoney(p.priceCents)}<span className="text-sm font-normal text-ink-2"> a month</span></p>
                  <ul className="tnum mt-4 grid gap-1.5 text-sm text-ink-2"><li>{formatBytes(l.storageBytes)} storage</li><li>{formatNumber(l.objects)} objects</li><li>{formatBytes(l.egressBytes)} egress a month</li><li>{formatNumber(l.apiCalls)} API calls a month</li><li>{formatBytes(l.maxObjectBytes)} largest object</li><li>{l.buckets} buckets, {l.members} members</li></ul>
                </div>
                {!current && <PlanButton plan={k} variant={planRank(k) > planRank(s.plan) ? 'primary' : 'secondary'} label={planRank(k) > planRank(s.plan) ? `Upgrade to ${p.name}` : `Switch to ${p.name} at period end`} />}
              </Surface>
            </li>
          )
        })}
      </ul>
      {s.plan !== 'free' && !s.cancelAtPeriodEnd && <div className="mt-6"><Cancel /></div>}
    </>
  )
}
