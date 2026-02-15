import type { Metadata } from 'next'
import Link from 'next/link'
import { Badge, StatusBadge } from '@/components/ui/badge'
import { EmptyState, PageHeader, SectionTitle } from '@/components/ui/surface'
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/table'
import { requireWorkspace } from '@/lib/server/session'
import { formatDateTime, timeAgo } from '@/lib/utils'
import { listBuckets } from '@/modules/buckets'
import { listRules, listRuns } from '@/modules/lifecycle'
import { formatBytes } from '@/modules/plans'
import { can } from '@/modules/workspaces/rbac'
import { NewRuleForm, RuleActions } from './rule-forms'

export const metadata: Metadata = { title: 'Lifecycle rules' }

const describeAge = (s: number) => (s % 86_400 === 0 ? `${s / 86_400} day${s === 86_400 ? '' : 's'}` : s % 3600 === 0 ? `${s / 3600} hour${s === 3600 ? '' : 's'}` : `${Math.round(s / 60)} minutes`)

export default async function LifecyclePage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const sp = await searchParams
  const { ctx } = await requireWorkspace('/app/lifecycle', 'lifecycle.read')
  const [rules, runs, buckets] = await Promise.all([listRules(ctx), listRuns(ctx, undefined, 15), listBuckets(ctx)])
  const manage = can(ctx, 'lifecycle.manage')
  return (
    <>
      <PageHeader title="Lifecycle rules" description="Rules delete or flag objects for you by prefix, tag and age. Always preview first: a dry run shows what a rule would touch before it touches anything." />
      {rules.length === 0 ? <EmptyState title="No rules yet" description="Try: expire everything under tmp/ after 24 hours." /> : (
        <Table aria-label="Lifecycle rules">
          <THead><tr><Th>Rule</Th><Th>Matches</Th><Th>Status</Th><Th>Last run</Th><Th><span className="sr-only">Actions</span></Th></tr></THead>
          <TBody>{rules.map((r) => (
            <Tr key={r.id}>
              <Td label="Rule"><Link href={`/app/lifecycle/${r.id}`} className="font-medium underline-offset-2 hover:underline">{r.name}</Link><span className="block text-[13px] text-muted">{r.action === 'expire' ? 'Delete' : 'Mark cold'}</span></Td>
              <Td label="Matches" className="text-ink-2"><span className="font-mono text-xs">{r.bucketSlug}/{r.prefix}</span>{r.tag && <> tagged <Badge>{r.tag}</Badge></>} older than {describeAge(r.minAgeSeconds)} since {r.since === 'created' ? 'creation' : 'last read'}</Td>
              <Td label="Status">{r.enabled ? <StatusBadge status="active" /> : <Badge>Off</Badge>}</Td>
              <Td label="Last run" className="tnum text-ink-2">{r.lastRunAt ? timeAgo(r.lastRunAt) : 'Never'}</Td>
              <Td className="sm:text-right"><RuleActions id={r.id} enabled={r.enabled} canManage={manage} /></Td>
            </Tr>
          ))}</TBody>
        </Table>
      )}
      {manage && buckets.length > 0 && (
        <section className="mt-10" aria-labelledby="new-rule-h">
          <h2 id="new-rule-h" className="mb-1 text-base font-semibold text-ink">New rule</h2>
          <p className="mb-4 text-sm text-ink-2">It is saved turned off. Preview, then open the rule and turn it on.</p>
          <NewRuleForm buckets={buckets} defaults={sp.new ? { name: 'Expire tmp/ after 24 hours', prefix: 'tmp/' } : undefined} />
        </section>
      )}
      {manage && buckets.length === 0 && <p className="mt-8 text-sm text-ink-2">Create a bucket before adding rules.</p>}
      <section className="mt-10">
        <SectionTitle title="Run history" description="Scheduled runs happen every 15 minutes for rules that are on. Dry runs are listed too." />
        {runs.length === 0 ? <p className="text-sm text-ink-2">No runs yet.</p> : (
          <Table aria-label="Run history">
            <THead><tr><Th>When</Th><Th>Rule</Th><Th>Kind</Th><Th>Matched</Th><Th>Acted on</Th><Th>Status</Th></tr></THead>
            <TBody>{runs.map((r) => (
              <Tr key={r.id}>
                <Td label="When" className="tnum text-ink-2" title={formatDateTime(r.startedAt)}>{timeAgo(r.startedAt)}</Td>
                <Td label="Rule"><Link href={`/app/lifecycle/${r.ruleId}`} className="underline-offset-2 hover:underline">{r.ruleName}</Link></Td>
                <Td label="Kind">{r.dryRun ? 'Dry run' : r.trigger === 'manual' ? 'Run now' : 'Scheduled'}</Td>
                <Td label="Matched" className="tnum">{r.matched} ({formatBytes(r.matchedBytes)})</Td>
                <Td label="Acted on" className="tnum">{r.dryRun ? 'None' : r.acted}</Td>
                <Td label="Status"><StatusBadge status={r.status} /></Td>
              </Tr>
            ))}</TBody>
          </Table>
        )}
      </section>
    </>
  )
}
