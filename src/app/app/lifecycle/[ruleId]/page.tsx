import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Badge, StatusBadge } from '@/components/ui/badge'
import { Notice, PageHeader, SectionTitle } from '@/components/ui/surface'
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/table'
import { requireWorkspace } from '@/lib/server/session'
import { DomainError } from '@/lib/errors'
import { formatDateTime, timeAgo } from '@/lib/utils'
import { listBuckets } from '@/modules/buckets'
import { getRule, listRuns } from '@/modules/lifecycle'
import { formatBytes } from '@/modules/plans'
import { can } from '@/modules/workspaces/rbac'
import { EditRuleForm, RuleActions, splitAge } from '../rule-forms'

export const metadata: Metadata = { title: 'Lifecycle rule' }

export default async function RulePage({ params, searchParams }: { params: Promise<{ ruleId: string }>; searchParams: Promise<{ created?: string }> }) {
  const { ruleId } = await params
  const sp = await searchParams
  const { ctx } = await requireWorkspace(`/app/lifecycle/${ruleId}`, 'lifecycle.read')
  let rule
  try { rule = await getRule(ctx, ruleId) } catch (e) { if (e instanceof DomainError && e.code === 'NOT_FOUND') notFound(); throw e }
  const [runs, buckets] = await Promise.all([listRuns(ctx, ruleId, 30), listBuckets(ctx)])
  const manage = can(ctx, 'lifecycle.manage')
  const a = splitAge(rule.minAgeSeconds)
  return (
    <>
      <PageHeader title={rule.name} description={<>In <span className="font-mono text-xs">{rule.bucketSlug}</span> {rule.enabled ? <StatusBadge status="active" /> : <Badge>Off</Badge>}</>} actions={<RuleActions id={rule.id} enabled={rule.enabled} canManage={manage} />} />
      {sp.created && <div className="mb-6"><Notice tone="accent" title="Rule saved, and it is off">Run a dry run to see what it matches, then turn it on.</Notice></div>}
      {manage ? <EditRuleForm id={rule.id} buckets={buckets} d={{ name: rule.name, bucket: rule.bucketSlug, prefix: rule.prefix, tag: rule.tag, age: a.age, unit: a.unit, since: rule.since, action: rule.action }} />
        : <p className="text-sm text-ink-2">Only admins can edit rules.</p>}
      <section className="mt-10">
        <SectionTitle title="Run history" />
        {runs.length === 0 ? <p className="text-sm text-ink-2">This rule has not run yet.</p> : (
          <Table aria-label="Run history">
            <THead><tr><Th>When</Th><Th>Kind</Th><Th>Matched</Th><Th>Acted on</Th><Th>Status</Th></tr></THead>
            <TBody>{runs.map((r) => (
              <Tr key={r.id}><Td label="When" className="tnum text-ink-2" title={formatDateTime(r.startedAt)}>{timeAgo(r.startedAt)}</Td><Td label="Kind">{r.dryRun ? 'Dry run' : r.trigger === 'manual' ? 'Run now' : 'Scheduled'}</Td><Td label="Matched" className="tnum">{r.matched} ({formatBytes(r.matchedBytes)})</Td><Td label="Acted on" className="tnum">{r.dryRun ? 'None' : r.acted}</Td><Td label="Status"><StatusBadge status={r.status} /></Td></Tr>
            ))}</TBody>
          </Table>
        )}
      </section>
      <p className="mt-8 text-sm"><Link href="/app/lifecycle" className="underline underline-offset-2">Back to all rules</Link></p>
    </>
  )
}
