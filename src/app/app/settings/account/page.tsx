import type { Metadata } from 'next'
import { Notice, PageHeader, SectionTitle, Surface } from '@/components/ui/surface'
import { requireAuth } from '@/lib/server/session'
import { deletionPlan } from '@/modules/identity/lifecycle'
import { DeactivateButton, DeleteButton } from './controls'

export const metadata: Metadata = { title: 'Deactivate or delete' }
export const dynamic = 'force-dynamic'

export default async function AccountPage() {
  const { user } = await requireAuth({ next: '/app/settings/account' })
  const plan = await deletionPlan(user.id)
  return (
    <>
      <PageHeader title="Deactivate or delete" description="Two different things. Deactivating is a pause you can undo; deleting is permanent. Both ask for your password." />
      <div className="grid max-w-2xl gap-10">
        <section>
          <SectionTitle title="Deactivate" />
          <Surface className="grid gap-4 p-5">
            <p className="text-sm text-ink-2">Signs you out everywhere and pauses the workspaces you solely own: their API keys and signed links stop. Nothing is deleted. Log in again and choose Reactivate to resume.</p>
            <div><DeactivateButton hasPassword={user.hasPassword} /></div>
          </Surface>
        </section>
        <section>
          <SectionTitle title="Delete account" description="Permanent. There is no waiting period and it cannot be undone." />
          <Surface className="grid gap-6 p-5">
            <div className="grid gap-5">
              <PlanGroup title="Deleted together with you" empty="No workspace has only you in it." note="You are the only member. These are permanently deleted with their buckets, objects, links and keys." items={plan.willDelete.map((o) => ({ key: o.id, node: o.name }))} />
              <PlanGroup title="Hand over ownership first" empty="You are not the only owner of any workspace that has other members." tone="warn" note="Other people depend on these. Make someone else an owner under Settings, Members, then come back."
                items={plan.blocked.map((o) => ({ key: o.id, node: `${o.name}, ${o.members} members` }))} />
              <PlanGroup title="You simply leave" empty="You belong to no other workspaces." note="Others keep running without you. API keys you made there are revoked." items={plan.willLeave.map((o) => ({ key: o.id, node: o.name }))} />
            </div>
            {plan.blocked.length > 0 ? <Notice tone="warn" title="Deleting is blocked">Hand over ownership of the workspaces above, then return to this page.</Notice> : <div><DeleteButton hasPassword={user.hasPassword} /></div>}
          </Surface>
        </section>
      </div>
    </>
  )
}

function PlanGroup({ title, note, empty, items, tone }: { title: string; note: string; empty: string; items: { key: string; node: React.ReactNode }[]; tone?: 'warn' }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-ink">{title} <span className="font-normal text-muted">{items.length}</span></h3>
      {items.length === 0 ? <p className="mt-1 text-sm text-muted">{empty}</p> : (
        <>
          <p className="mt-1 text-sm text-ink-2">{note}</p>
          <ul className={`mt-2 grid gap-1 rounded-lg px-4 py-3 text-sm text-ink ${tone === 'warn' ? 'bg-warn-soft' : 'bg-surface-2'}`}>{items.map((i) => <li key={i.key}>{i.node}</li>)}</ul>
        </>
      )}
    </div>
  )
}
