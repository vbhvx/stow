'use server'
import { revalidatePath } from 'next/cache'
import { cancelSubscription, changePlan, resumeSubscription } from '@/modules/billing'
import { isPlanKey } from '@/modules/plans'
import { DomainError } from '@/lib/errors'
import { formatDate } from '@/lib/utils'
import type { ActionState } from '@/lib/server/actions'
import { wact } from '@/app/_lib/act'

const refresh = () => revalidatePath('/app', 'layout')

export async function changePlanAction(plan: string, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    if (!isPlanKey(plan)) throw new DomainError('VALIDATION', 'Unknown plan.')
    const r = await changePlan(ctx, plan)
    refresh()
    return { ok: true, message: r.effective === 'now' ? 'Plan changed (simulated). An invoice was recorded.' : `Scheduled: the change happens on ${formatDate(r.at)}.` }
  })
}
export async function cancelAction(_: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await cancelSubscription(ctx); refresh(); return { ok: true, message: 'Your plan ends at the close of the period; you drop to Free.' } })
}
export async function resumeAction(_: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await resumeSubscription(ctx); refresh(); return { ok: true, message: 'Plan resumed.' } })
}
