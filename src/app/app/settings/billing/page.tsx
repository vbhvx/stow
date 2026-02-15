import type { Metadata } from 'next'
import { Badge, StatusBadge } from '@/components/ui/badge'
import { EmptyState, Notice, PageHeader, SectionTitle, Surface } from '@/components/ui/surface'
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/table'
import { requireWorkspace } from '@/lib/server/session'
import { formatDate, formatMoney } from '@/lib/utils'
import { getBilling } from '@/modules/billing'
import { PLANS } from '@/modules/plans'
import { AddCardForm, CardActions } from './forms'

export const metadata: Metadata = { title: 'Billing' }

export default async function BillingPage() {
  const { ctx } = await requireWorkspace('/app/settings/billing', 'billing.manage')
  const b = await getBilling(ctx)
  return (
    <>
      <PageHeader title="Billing" description="Cards and invoices for this workspace." />
      <div className="mb-8"><Notice tone="accent" title="Billing is simulated">No payment provider is connected. Cards keep only a brand and last four digits, and invoices are records, not charges.</Notice></div>
      <div className="grid gap-10">
        <section><SectionTitle title="Current plan" /><Surface className="flex flex-wrap items-center justify-between gap-3 p-5"><div><p className="text-lg font-semibold text-ink">{PLANS[b.subscription.plan].name} <span className="text-sm font-normal text-ink-2">{formatMoney(PLANS[b.subscription.plan].priceCents)} a month</span></p><p className="text-sm text-ink-2">Current period ends {formatDate(b.subscription.periodEnd)}{b.subscription.pendingPlan ? `, then ${PLANS[b.subscription.pendingPlan].name}` : ''}.</p></div><a className="text-sm font-medium underline underline-offset-2" href="/app/settings/subscription">Change plan</a></Surface></section>
        <section>
          <SectionTitle title="Payment cards" />
          {b.cards.length === 0 ? <EmptyState title="No card" description="Add a simulated card to switch to a paid plan." /> : (
            <Surface><ul className="divide-y divide-line">{b.cards.map((c) => <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"><span><span className="font-medium text-ink">{c.brand} ending {c.last4}</span> <span className="text-muted">expires {String(c.expMonth).padStart(2, '0')}/{c.expYear}</span> {c.isDefault && <Badge tone="accent">Default</Badge>}</span><CardActions id={c.id} isDefault={c.isDefault} /></li>)}</ul></Surface>
          )}
          <div className="mt-5"><AddCardForm /></div>
        </section>
        <section>
          <SectionTitle title="Invoices" />
          {b.invoices.length === 0 ? <p className="text-sm text-ink-2">No invoices yet. The Free plan has none.</p> : (
            <Table aria-label="Invoices"><THead><tr><Th>Number</Th><Th>Description</Th><Th>Issued</Th><Th>Amount</Th><Th>Status</Th></tr></THead>
              <TBody>{b.invoices.map((i) => <Tr key={i.id}><Td label="Number" className="font-mono text-xs">{i.number}</Td><Td label="Description">{i.description}{i.cardLast4 && <span className="block text-[13px] text-muted">card ending {i.cardLast4}</span>}</Td><Td label="Issued" className="tnum">{formatDate(i.issuedAt)}</Td><Td label="Amount" className="tnum">{formatMoney(i.amountCents)}</Td><Td label="Status"><StatusBadge status={i.status} /></Td></Tr>)}</TBody></Table>
          )}
        </section>
      </div>
    </>
  )
}
