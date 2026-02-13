import { newId } from '@/lib/ids'
import { tx as withDb, type Tx } from '@/lib/db'
import { DomainError } from '@/lib/errors'
import { append } from '../audit'
import { enqueue } from '../outbox'
import { PLANS, limitsFor, planRank, type PlanKey } from '../plans'
import { auditCtx, need } from '../workspaces/guard'
import type { Ctx } from '../workspaces/rbac'
import { stored } from '../usage'

/**
 * Everything here is simulated. No payment provider exists: cards are never stored beyond brand and last four digits,
 * "charges" are invoice rows, and nothing leaves the database.
 */
export interface SubscriptionView { plan: PlanKey; status: 'active' | 'canceled'; cancelAtPeriodEnd: boolean; pendingPlan: PlanKey | null; periodStart: Date; periodEnd: Date }
export interface CardRow { id: string; brand: string; last4: string; expMonth: number; expYear: number; isDefault: boolean }
export interface InvoiceRow { id: string; number: string; plan: string; description: string; amountCents: number; status: string; cardLast4: string | null; issuedAt: Date; periodStart: Date; periodEnd: Date }

export async function getBilling(ctx: Ctx) {
  need(ctx, 'billing.manage')
  return withDb(async (tx) => {
    const s = await tx.one<any>(`SELECT * FROM subscriptions WHERE workspace_id = $1`, [ctx.workspaceId])
    const cards = await tx.rows<any>(`SELECT * FROM payment_methods WHERE workspace_id = $1 ORDER BY is_default DESC, created_at`, [ctx.workspaceId])
    const invoices = await tx.rows<any>(`SELECT * FROM invoices WHERE workspace_id = $1 ORDER BY issued_at DESC LIMIT 50`, [ctx.workspaceId])
    return {
      subscription: { plan: s.plan, status: s.status, cancelAtPeriodEnd: s.cancel_at_period_end, pendingPlan: s.pending_plan, periodStart: s.period_start, periodEnd: s.period_end } as SubscriptionView,
      cards: cards.map((c): CardRow => ({ id: c.id, brand: c.brand, last4: c.last4, expMonth: c.exp_month, expYear: c.exp_year, isDefault: c.is_default })),
      invoices: invoices.map((i): InvoiceRow => ({ id: i.id, number: i.number, plan: i.plan, description: i.description, amountCents: i.amount_cents, status: i.status, cardLast4: i.card_last4, issuedAt: i.issued_at, periodStart: i.period_start, periodEnd: i.period_end })),
    }
  }, { readOnly: true })
}

const luhn = (n: string) => { let s = 0; [...n].reverse().forEach((d, i) => { let x = Number(d); if (i % 2) { x *= 2; if (x > 9) x -= 9 } s += x }); return s % 10 === 0 }
const brandOf = (n: string) => (/^4/.test(n) ? 'Visa' : /^(5[1-5]|2[2-7])/.test(n) ? 'Mastercard' : /^3[47]/.test(n) ? 'Amex' : 'Card')

/** Accepts a number, keeps only brand and last four. Use 4242 4242 4242 4242 for a working simulated card. */
export async function addCard(ctx: Ctx, input: { number: string; expMonth: number; expYear: number }) {
  need(ctx, 'billing.manage')
  const num = input.number.replace(/[\s-]/g, '')
  if (!/^\d{13,19}$/.test(num) || !luhn(num)) throw new DomainError('VALIDATION', 'That card number is not valid. Use 4242 4242 4242 4242 for a simulated card.', { field: 'number' })
  const y = input.expYear < 100 ? 2000 + input.expYear : input.expYear
  if (!(input.expMonth >= 1 && input.expMonth <= 12)) throw new DomainError('VALIDATION', 'Month is 1 to 12.', { field: 'expMonth' })
  if (y < new Date().getUTCFullYear() || (y === new Date().getUTCFullYear() && input.expMonth < new Date().getUTCMonth() + 1) || y > 2100) throw new DomainError('VALIDATION', 'That card has expired.', { field: 'expYear' })
  await withDb(async (tx) => {
    const n = (await tx.one<{ n: number }>(`SELECT count(*)::int AS n FROM payment_methods WHERE workspace_id = $1`, [ctx.workspaceId]))!.n
    if (n >= 5) throw new DomainError('VALIDATION', 'At most 5 cards.')
    const id = newId('pay')
    await tx.query(`INSERT INTO payment_methods (id, workspace_id, brand, last4, exp_month, exp_year, is_default) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [id, ctx.workspaceId, brandOf(num), num.slice(-4), input.expMonth, y, n === 0])
    await auditCtx(tx, ctx, { action: 'billing.card_added', targetType: 'payment_method', targetId: id, detail: { brand: brandOf(num), last4: num.slice(-4), simulated: true } })
  })
}

export async function removeCard(ctx: Ctx, id: string) {
  need(ctx, 'billing.manage')
  await withDb(async (tx) => {
    const sub = await tx.one<{ plan: PlanKey; cancel_at_period_end: boolean }>(`SELECT plan, cancel_at_period_end FROM subscriptions WHERE workspace_id = $1`, [ctx.workspaceId])
    const cards = await tx.rows<any>(`SELECT id FROM payment_methods WHERE workspace_id = $1`, [ctx.workspaceId])
    if (sub!.plan !== 'free' && !sub!.cancel_at_period_end && cards.length <= 1 && cards[0]?.id === id) throw new DomainError('CONFLICT', 'A paid plan needs a card on file. Add another card or cancel the plan first.')
    const r = await tx.query(`DELETE FROM payment_methods WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId])
    if (!r.rowCount) throw new DomainError('NOT_FOUND', 'Card not found.')
    await tx.query(`UPDATE payment_methods SET is_default = true WHERE id = (SELECT id FROM payment_methods WHERE workspace_id = $1 ORDER BY created_at LIMIT 1) AND NOT EXISTS (SELECT 1 FROM payment_methods WHERE workspace_id = $1 AND is_default)`, [ctx.workspaceId])
    await auditCtx(tx, ctx, { action: 'billing.card_removed', targetType: 'payment_method', targetId: id })
  })
}

export async function setDefaultCard(ctx: Ctx, id: string) {
  need(ctx, 'billing.manage')
  await withDb(async (tx) => {
    const own = await tx.one(`SELECT 1 FROM payment_methods WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId])
    if (!own) throw new DomainError('NOT_FOUND', 'Card not found.')
    await tx.query(`UPDATE payment_methods SET is_default = (id = $2) WHERE workspace_id = $1`, [ctx.workspaceId, id])
  })
}

const invoiceNumber = () => `STW-${new Date().getUTCFullYear()}-${Math.floor(Math.random() * 900000 + 100000)}`

async function issueInvoice(tx: Tx, workspaceId: string, plan: PlanKey, description: string, start: Date, end: Date) {
  const cents = PLANS[plan].priceCents
  if (cents === 0) return
  const card = await tx.one<{ last4: string }>(`SELECT last4 FROM payment_methods WHERE workspace_id = $1 ORDER BY is_default DESC LIMIT 1`, [workspaceId])
  await tx.query(`INSERT INTO invoices (id, workspace_id, number, plan, description, amount_cents, card_last4, period_start, period_end) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [newId('bil'), workspaceId, invoiceNumber(), plan, description, cents, card?.last4 ?? null, start, end])
}

/** Does this workspace's current usage fit inside `plan`? Returns the first metric that does not. */
export async function fits(tx: Tx, workspaceId: string, plan: PlanKey): Promise<string | null> {
  const l = limitsFor(plan)
  const s = await stored(tx, workspaceId)
  const buckets = (await tx.one<{ n: number }>(`SELECT count(*)::int AS n FROM buckets WHERE workspace_id = $1 AND deleted_at IS NULL`, [workspaceId]))!.n
  const members = (await tx.one<{ n: number }>(`SELECT count(*)::int AS n FROM memberships WHERE workspace_id = $1`, [workspaceId]))!.n
  if (s.bytes > l.storageBytes) return 'storage'
  if (s.objects > l.objects) return 'objects'
  if (buckets > l.buckets) return 'buckets'
  if (members > l.members) return 'members'
  return null
}

/** Upgrades apply now and are invoiced; downgrades take effect at period end. */
export async function changePlan(ctx: Ctx, target: PlanKey) {
  need(ctx, 'billing.manage')
  if (!PLANS[target]) throw new DomainError('VALIDATION', 'Unknown plan.', { field: 'plan' })
  return withDb(async (tx) => {
    const s = await tx.one<any>(`SELECT * FROM subscriptions WHERE workspace_id = $1 FOR UPDATE`, [ctx.workspaceId])
    const current: PlanKey = s.plan
    if (target === current && !s.pending_plan && !s.cancel_at_period_end) throw new DomainError('CONFLICT', `You are already on ${PLANS[current].name}.`)
    if (planRank(target) > planRank(current)) {
      const card = await tx.one(`SELECT 1 FROM payment_methods WHERE workspace_id = $1`, [ctx.workspaceId])
      if (!card) throw new DomainError('CONFLICT', 'Add a simulated card before choosing a paid plan.', { code: 'NO_CARD' })
      const start = new Date(), end = new Date(start.getTime() + 30 * 86_400_000)
      await tx.query(`UPDATE subscriptions SET plan = $2, status = 'active', cancel_at_period_end = false, pending_plan = NULL, period_start = $3, period_end = $4 WHERE workspace_id = $1`, [ctx.workspaceId, target, start, end])
      await tx.query(`UPDATE workspaces SET plan = $2 WHERE id = $1`, [ctx.workspaceId, target])
      await issueInvoice(tx, ctx.workspaceId, target, `${PLANS[target].name} plan, 30 days (simulated)`, start, end)
      await auditCtx(tx, ctx, { action: 'billing.plan_upgraded', targetType: 'subscription', targetId: ctx.workspaceId, before: { plan: current }, after: { plan: target, simulated: true } })
      return { effective: 'now' as const }
    }
    if (target === current) {
      // Same plan chosen while a downgrade or cancellation is pending: that is "keep my plan".
      await tx.query(`UPDATE subscriptions SET pending_plan = NULL, cancel_at_period_end = false WHERE workspace_id = $1`, [ctx.workspaceId])
      await auditCtx(tx, ctx, { action: 'billing.downgrade_cancelled', targetType: 'subscription', targetId: ctx.workspaceId })
      return { effective: 'now' as const }
    }
    const blocker = await fits(tx, ctx.workspaceId, target)
    if (blocker) throw new DomainError('CONFLICT', `Your current ${blocker} use is above the ${PLANS[target].name} limit. Reduce it first.`, { metric: blocker })
    await tx.query(`UPDATE subscriptions SET pending_plan = $2, cancel_at_period_end = ($2 = 'free') WHERE workspace_id = $1`, [ctx.workspaceId, target])
    await auditCtx(tx, ctx, { action: 'billing.downgrade_scheduled', targetType: 'subscription', targetId: ctx.workspaceId, before: { plan: current }, after: { plan: target, at: s.period_end } })
    return { effective: 'period_end' as const, at: s.period_end as Date }
  })
}

export async function cancelSubscription(ctx: Ctx) {
  need(ctx, 'billing.manage')
  await withDb(async (tx) => {
    const s = await tx.one<any>(`SELECT * FROM subscriptions WHERE workspace_id = $1 FOR UPDATE`, [ctx.workspaceId])
    if (s.plan === 'free') throw new DomainError('CONFLICT', 'The Free plan has nothing to cancel.')
    const blocker = await fits(tx, ctx.workspaceId, 'free')
    if (blocker) throw new DomainError('CONFLICT', `Your current ${blocker} use is above the Free limit. Reduce it before canceling.`, { metric: blocker })
    await tx.query(`UPDATE subscriptions SET cancel_at_period_end = true, pending_plan = 'free' WHERE workspace_id = $1`, [ctx.workspaceId])
    await auditCtx(tx, ctx, { action: 'billing.canceled', targetType: 'subscription', targetId: ctx.workspaceId, detail: { endsAt: s.period_end } })
  })
}

export async function resumeSubscription(ctx: Ctx) {
  need(ctx, 'billing.manage')
  await withDb(async (tx) => {
    const r = await tx.query(`UPDATE subscriptions SET cancel_at_period_end = false, pending_plan = NULL WHERE workspace_id = $1 AND (cancel_at_period_end OR pending_plan IS NOT NULL)`, [ctx.workspaceId])
    if (!r.rowCount) throw new DomainError('CONFLICT', 'Nothing to resume.')
    await auditCtx(tx, ctx, { action: 'billing.resumed', targetType: 'subscription', targetId: ctx.workspaceId })
  })
}

/** Daily job: applies pending downgrades and "charges" renewals whose period ended (simulated). */
export async function renewDueSubscriptions(now = new Date()): Promise<{ renewed: number; downgraded: number }> {
  const due = await withDb((tx) => tx.rows<any>(`SELECT * FROM subscriptions WHERE period_end <= $1`, [now]), { readOnly: true })
  let renewed = 0, downgraded = 0
  for (const s of due) {
    await withDb(async (tx) => {
      const locked = await tx.one<any>(`SELECT * FROM subscriptions WHERE workspace_id = $1 AND period_end <= $2 FOR UPDATE SKIP LOCKED`, [s.workspace_id, now])
      if (!locked) return
      const start = new Date(locked.period_end), end = new Date(start.getTime() + 30 * 86_400_000)
      const next: PlanKey = locked.pending_plan ?? locked.plan
      if (next !== locked.plan) {
        const over = await fits(tx, s.workspace_id, next)
        if (over) {
          // Usage grew past the target since it was scheduled: keep the current plan and say why.
          await tx.query(`UPDATE subscriptions SET pending_plan = NULL, cancel_at_period_end = false, period_start = $2, period_end = $3 WHERE workspace_id = $1`, [s.workspace_id, start, end])
          await issueInvoice(tx, s.workspace_id, locked.plan, `${PLANS[locked.plan as PlanKey].name} plan renewal (simulated)`, start, end)
          await enqueue(tx, { topic: 'notify', payload: { workspaceId: s.workspace_id, audience: 'owners', kind: 'billing', title: 'Downgrade skipped', body: `Your ${over} use is above the ${PLANS[next].name} limit, so your plan renewed unchanged.` } }, s.workspace_id)
          renewed++
          return
        }
        await tx.query(`UPDATE subscriptions SET plan = $2, pending_plan = NULL, cancel_at_period_end = false, period_start = $3, period_end = $4 WHERE workspace_id = $1`, [s.workspace_id, next, start, end])
        await tx.query(`UPDATE workspaces SET plan = $2 WHERE id = $1`, [s.workspace_id, next])
        await issueInvoice(tx, s.workspace_id, next, `${PLANS[next].name} plan (simulated)`, start, end)
        await append(tx, { workspaceId: s.workspace_id, actorType: 'system', action: 'billing.plan_changed_at_period_end', after: { from: locked.plan, to: next } })
        downgraded++
      } else {
        await tx.query(`UPDATE subscriptions SET period_start = $2, period_end = $3 WHERE workspace_id = $1`, [s.workspace_id, start, end])
        await issueInvoice(tx, s.workspace_id, next, `${PLANS[next].name} plan renewal (simulated)`, start, end)
        renewed++
      }
    })
  }
  return { renewed, downgraded }
}
