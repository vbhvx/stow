'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createRule, deleteRule, dryRun, runRuleNow, updateRule } from '@/modules/lifecycle'
import { formatBytes } from '@/modules/plans'
import type { ActionState } from '@/lib/server/actions'
import { field, wact } from '@/app/_lib/act'

const refresh = () => revalidatePath('/app/lifecycle', 'layout')

function params(fd: FormData) {
  return {
    bucket: field(fd, 'bucket'), prefix: field(fd, 'prefix').trim(), tag: field(fd, 'tag').trim().toLowerCase() || null,
    minAgeSeconds: Math.round(Number(field(fd, 'age') || 0) * Number(field(fd, 'unit') || 86_400)),
    since: field(fd, 'since') === 'last_access' ? ('last_access' as const) : ('created' as const), action: field(fd, 'action') === 'mark_cold' ? ('mark_cold' as const) : ('expire' as const),
  }
}

const previewMessage = (p: { matched: number; matchedBytes: number }) =>
  `${p.matched.toLocaleString('en')} object${p.matched === 1 ? '' : 's'}, ${formatBytes(p.matchedBytes)} would be affected. Nothing was changed.`

export async function previewRuleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => ({ ok: true, message: previewMessage(await dryRun(ctx, { draft: params(fd) })) }))
}

export async function createRuleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const r = await createRule(ctx, { name: field(fd, 'name'), ...params(fd), enabled: false })
    refresh()
    redirect(`/app/lifecycle/${r.id}?created=1`)
  })
}

export async function updateRuleAction(ruleId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const p = params(fd)
    await updateRule(ctx, ruleId, { name: field(fd, 'name'), prefix: p.prefix, tag: p.tag, minAgeSeconds: p.minAgeSeconds, since: p.since, action: p.action })
    refresh()
    return { ok: true, message: 'Rule saved. Run a dry run to see what it matches now.' }
  })
}

export async function dryRunRuleAction(ruleId: string, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { const p = await dryRun(ctx, { ruleId }); refresh(); return { ok: true, message: previewMessage(p), data: { sample: p.sample } } })
}

export async function toggleRuleAction(ruleId: string, enable: boolean, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await updateRule(ctx, ruleId, { enabled: enable }); refresh(); return { ok: true, message: enable ? 'Rule turned on. It runs every 15 minutes.' : 'Rule turned off.' } })
}

export async function runRuleAction(ruleId: string, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const r = await runRuleNow(ctx, ruleId)
    refresh()
    return { ok: true, message: `Ran now: ${r.matched} matched, ${r.acted} acted on.` }
  })
}

export async function deleteRuleAction(ruleId: string, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await deleteRule(ctx, ruleId); refresh(); redirect('/app/lifecycle') })
}
