import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { describe, expect, it } from 'vitest'
import { DomainError } from '@/lib/errors'
import { authenticateKey, createKey, listKeys, revokeKey } from '@/modules/apikeys'
import { addBucketRule, getObjectPolicy, removeRule, setObjectPolicy } from '@/modules/policies'
import { getObject, openObject } from '@/modules/objects'
import { createLink } from '@/modules/links'
import { redeemLink } from '@/modules/links'
import { createEndpoint, deliverDue, listDeliveries, sendTest, signPayload } from '@/modules/webhooks'
import { addCard, cancelSubscription, changePlan, getBilling, renewDueSubscriptions, resumeSubscription } from '@/modules/billing'
import { changeRole, invite, listMembers, previewInvitation, removeMember, acceptInvitation, loadUserCtx, listWorkspaces } from '@/modules/workspaces'
import { deactivateAccount, deletionPlan, requestAccountDeletion } from '@/modules/identity/lifecycle'
import { login } from '@/modules/identity'
import { createThread, getThread, listThreads, reply, setThreadStatus } from '@/modules/inbox'
import { listAudit } from '@/modules/audit'
import { checkQuotaAlerts, usageSeries } from '@/modules/usage'
import { listNotifications, markAllRead, unreadCount } from '@/modules/notifications'
import { drainAll, makeBucket, makeOwner, makeUser, PASSWORD, put, sql, addMember } from '../helpers'

const code = async (p: Promise<unknown>) => { try { await p } catch (e) { return (e as DomainError).code } return 'NO_ERROR' }

describe('API keys', () => {
  it('authenticate by Bearer, scope to buckets, and stop when revoked', async () => {
    const { ctx } = await makeOwner()
    const a = await makeBucket(ctx), b = await makeBucket(ctx)
    const k = await createKey(ctx, { name: 'ci', permission: 'write', bucketIds: [a.id] })
    expect(k.key).toMatch(/^stw_live_[a-z0-9]{8}_[a-z0-9]{32}$/)
    const kctx = (await authenticateKey(k.key))!
    expect(kctx.principal).toMatchObject({ kind: 'key', permission: 'write', bucketIds: [a.id] })
    await put(kctx, a.slug, 'k.txt', 'k')
    expect(await code(put(kctx, b.slug, 'k.txt', 'k'))).toBe('NOT_FOUND')
    expect(await authenticateKey(k.key.slice(0, -1) + (k.key.endsWith('a') ? 'b' : 'a'))).toBeNull()
    expect(await authenticateKey('stw_live_nonsense')).toBeNull()
    const listed = await listKeys(ctx)
    expect(JSON.stringify(listed)).not.toContain(k.key.split('_').pop()!)
    await revokeKey(ctx, k.id)
    expect(await authenticateKey(k.key)).toBeNull()
  })
  it('need a verified email, and read keys cannot write', async () => {
    const un = await makeOwner({ verified: false })
    expect(await code(createKey(un.ctx, { name: 'x', permission: 'read' }))).toBe('EMAIL_NOT_VERIFIED')
    const { ctx } = await makeOwner()
    const b = await makeBucket(ctx)
    const k = await createKey(ctx, { name: 'ro', permission: 'read' })
    const kctx = (await authenticateKey(k.key))!
    expect(await code(put(kctx, b.slug, 'x', 'x'))).toBe('FORBIDDEN')
    expect(await code(createKey(kctx, { name: 'y', permission: 'read' }))).toBe('FORBIDDEN')
  })
  it('expired keys do not authenticate', async () => {
    const { ctx } = await makeOwner()
    const k = await createKey(ctx, { name: 'short', permission: 'read', expiresInDays: 1 })
    await sql(`UPDATE api_keys SET expires_at = now() - interval '1 second' WHERE id = $1`, [k.id])
    expect(await authenticateKey(k.key)).toBeNull()
  })
})

describe('access policies', () => {
  it('deny rules override roles, object policy sets owner-only, rules can be removed', async () => {
    const o = await makeOwner()
    const ctx = { ...o.ctx, limitsOverride: { members: 20 } }
    const b = await makeBucket(ctx)
    const obj = await put(ctx, b.slug, 'secret/plan.txt', 'p')
    const viewer = await addMember(ctx, 'viewer'), member = await addMember(ctx, 'member')
    expect((await openObject(viewer.ctx, obj.id)).size).toBe(1)
    const rid = await addBucketRule(ctx, b.id, { effect: 'deny', principalType: 'role', principalRef: 'viewer', actions: ['read'], prefix: 'secret/' })
    expect(await code(openObject(viewer.ctx, obj.id))).toBe('FORBIDDEN')
    expect((await openObject(member.ctx, obj.id)).size).toBe(1)
    await removeRule(ctx, rid)
    expect((await openObject(viewer.ctx, obj.id)).size).toBe(1)
    await setObjectPolicy(ctx, obj.id, { accessMode: 'owner', rules: [] })
    expect(await code(openObject(member.ctx, obj.id))).toBe('FORBIDDEN')
    expect(await code(createLink(member.ctx, obj.id, { ttlSeconds: 60 }))).toBe('FORBIDDEN')
    await setObjectPolicy(ctx, obj.id, { accessMode: 'owner', rules: [{ effect: 'allow', principalType: 'user', principalRef: member.user.id, actions: ['read'] }] })
    expect((await openObject(member.ctx, obj.id)).size).toBe(1)
    expect((await getObjectPolicy(ctx, obj.id)).rules.length).toBe(1)
    expect(await code(setObjectPolicy(viewer.ctx, obj.id, { accessMode: 'workspace', rules: [] }))).toBe('FORBIDDEN')
    expect(await code(addBucketRule(member.ctx, b.id, { effect: 'deny', principalType: 'any', actions: ['read'] }))).toBe('FORBIDDEN')
    expect(await code(addBucketRule(ctx, b.id, { effect: 'deny', principalType: 'role', principalRef: 'nope', actions: ['read'] }))).toBe('VALIDATION')
    const audit = await listAudit(ctx.workspaceId, { action: 'object.policy_changed' })
    expect(audit.rows.length).toBe(2)
  })
})

describe('webhooks', () => {
  it('deliver signed events, retry failures with backoff, and fan out only subscribed events', async () => {
    const seen: { sig: string; body: string; id: string }[] = []
    let status = 200
    const srv = createServer((req, res) => {
      let body = ''
      req.on('data', (c) => (body += c))
      req.on('end', () => { seen.push({ sig: String(req.headers['stow-signature']), body, id: String(req.headers['stow-event-id']) }); res.statusCode = status; res.end('ok') })
    })
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r))
    const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/hook`
    try {
      const { ctx } = await makeOwner()
      const ep = await createEndpoint(ctx, { url, events: ['object.created', 'object.deleted'] })
      expect(ep.secret).toMatch(/^whsec_/)
      const b = await makeBucket(ctx)
      const o = await put(ctx, b.slug, 'w.txt', 'w')
      await createLink(ctx, o.id, { ttlSeconds: 60 })
      await drainAll()
      expect(await deliverDue(100)).toMatchObject({ delivered: 1 })
      expect(seen.length).toBe(1)
      const evt = JSON.parse(seen[0]!.body)
      expect(evt).toMatchObject({ type: 'object.created', workspace_id: ctx.workspaceId, data: { key: 'w.txt' } })
      const m = /t=(\d+),v1=([0-9a-f]{64})/.exec(seen[0]!.sig)!
      expect(m[2]).toBe(signPayload(ep.secret, Number(m[1]), seen[0]!.body))
      expect(seen[0]!.id).toBe(evt.id)
      // Failures retry later and eventually give up.
      status = 500
      await sendTest(ctx, ep.id)
      expect(await deliverDue(100)).toMatchObject({ retried: 1 })
      const d = (await listDeliveries(ctx, ep.id)).find((x) => x.status === 'pending')!
      expect(d).toMatchObject({ attempts: 1, lastStatus: 500 })
      await sql(`UPDATE webhook_deliveries SET attempts = 6, next_attempt_at = now() WHERE id = $1`, [d.id])
      expect(await deliverDue(100)).toMatchObject({ failed: 1 })
      expect(await code(createEndpoint(ctx, { url: 'http://127.0.0.1:1/x', events: [] }))).toBe('VALIDATION')
      expect(await code(createEndpoint(ctx, { url, events: ['bogus'] }))).toBe('VALIDATION')
    } finally { srv.close() }
  })
  it('fire quota.threshold once per metric and level', async () => {
    const { ctx, ws } = await makeOwner()
    await sql(`UPDATE workspaces SET limits_override = '{"objects":5}' WHERE id = $1`, [ws.id])
    const c = { ...ctx, limitsOverride: { objects: 5 } }
    await createEndpoint(c, { url: 'http://127.0.0.1:9/q', events: ['quota.threshold'] })
    const b = await makeBucket(c)
    for (let i = 0; i < 4; i++) await put(c, b.slug, `o${i}`, 'x')
    await checkQuotaAlerts(c.workspaceId, 'free', c.limitsOverride)
    await checkQuotaAlerts(c.workspaceId, 'free', c.limitsOverride)
    await drainAll()
    expect((await sql(`SELECT 1 FROM webhook_deliveries WHERE workspace_id = $1 AND event = 'quota.threshold'`, [c.workspaceId])).length).toBe(1)
    await put(c, b.slug, 'o4', 'x')
    await drainAll()
    expect((await sql(`SELECT 1 FROM webhook_deliveries WHERE workspace_id = $1 AND event = 'quota.threshold'`, [c.workspaceId])).length).toBe(2)
    const n = await listNotifications(ws.id ? c.principal.kind === 'user' ? c.principal.userId : '' : '', c.workspaceId)
    expect(n.some((x) => /quota/.test(x.title))).toBe(true)
    expect(await unreadCount((c.principal as { userId: string }).userId, c.workspaceId)).toBeGreaterThan(0)
    await markAllRead((c.principal as { userId: string }).userId, c.workspaceId)
    expect(await unreadCount((c.principal as { userId: string }).userId, c.workspaceId)).toBe(0)
  })
})

describe('simulated billing', () => {
  it('upgrades now with an invoice, schedules downgrades, cancels and resumes', async () => {
    const { ctx } = await makeOwner()
    expect(await code(changePlan(ctx, 'pro'))).toBe('CONFLICT')
    expect(await code(addCard(ctx, { number: '1234 5678 9012 3456', expMonth: 1, expYear: 2099 }))).toBe('VALIDATION')
    await addCard(ctx, { number: '4242 4242 4242 4242', expMonth: 12, expYear: 2099 })
    expect(await changePlan(ctx, 'pro')).toEqual({ effective: 'now' })
    let bill = await getBilling(ctx)
    expect(bill.subscription.plan).toBe('pro')
    expect(bill.invoices[0]).toMatchObject({ amountCents: 1200, cardLast4: '4242' })
    expect(JSON.stringify(bill)).not.toContain('4242424242424242')
    const fresh = (await loadUserCtx((ctx.principal as { userId: string }).userId, ctx.workspaceId))!
    expect(fresh.plan).toBe('pro')
    expect((await changePlan(fresh, 'free')).effective).toBe('period_end')
    bill = await getBilling(fresh)
    expect(bill.subscription).toMatchObject({ plan: 'pro', pendingPlan: 'free', cancelAtPeriodEnd: true })
    await resumeSubscription(fresh)
    expect((await getBilling(fresh)).subscription).toMatchObject({ pendingPlan: null, cancelAtPeriodEnd: false })
    await cancelSubscription(fresh)
    await sql(`UPDATE subscriptions SET period_end = now() - interval '1 hour' WHERE workspace_id = $1`, [ctx.workspaceId])
    expect((await renewDueSubscriptions()).downgraded).toBeGreaterThanOrEqual(1)
    expect((await getBilling(fresh)).subscription.plan).toBe('free')
    expect((await sql(`SELECT plan FROM workspaces WHERE id = $1`, [ctx.workspaceId]))[0].plan).toBe('free')
  })
  it('blocks a downgrade that current usage does not fit, and only owners manage billing', async () => {
    const o = await makeOwner()
    await addCard(o.ctx, { number: '4242424242424242', expMonth: 1, expYear: 2099 })
    await changePlan(o.ctx, 'pro')
    const ctx = (await loadUserCtx(o.user.id, o.ws.id))!
    await sql(`UPDATE workspaces SET plan = 'pro' WHERE id = $1`, [ctx.workspaceId])
    const b = await makeBucket(ctx)
    for (let i = 0; i < 4; i++) await makeBucket(ctx)
    expect(b.slug).toBeTruthy()
    expect(await code(changePlan(ctx, 'free'))).toBe('CONFLICT')
    const admin = await addMember({ ...ctx, limitsOverride: { members: 10 } }, 'admin')
    expect(await code(getBilling(admin.ctx))).toBe('FORBIDDEN')
  })
})

describe('members and invitations', () => {
  it('invite by email, accept as that user, change roles, keep one owner', async () => {
    const o = await makeOwner()
    const ctx = { ...o.ctx, limitsOverride: { members: 10 } }
    const u = await makeUser()
    const inv = await invite(ctx, { email: u.email, role: 'member' })
    await drainAll()
    const mail = await sql(`SELECT link FROM dev_mail WHERE to_email = $1 ORDER BY created_at DESC LIMIT 1`, [u.email])
    expect(mail[0].link).toBe(inv.link)
    const token = inv.link.split('/invite/')[1]!
    expect((await previewInvitation(token))?.state).toBe('pending')
    const wrong = await makeUser()
    expect(await code(acceptInvitation(wrong, token))).toBe('FORBIDDEN')
    await acceptInvitation(u, token)
    expect(await code(acceptInvitation(u, token))).toBe('TOKEN_USED')
    expect((await listMembers(ctx)).map((m) => m.role).sort()).toEqual(['member', 'owner'])
    await changeRole(ctx, u.id, 'admin')
    expect(await code(changeRole(ctx, o.user.id, 'member'))).toBe('LAST_OWNER')
    expect(await code(removeMember(ctx, o.user.id))).toBe('LAST_OWNER')
    const uctx = (await loadUserCtx(u.id, ctx.workspaceId))!
    expect(await code(changeRole(uctx, o.user.id, 'viewer'))).toBe('FORBIDDEN')
    await changeRole(ctx, u.id, 'owner')
    await changeRole(ctx, o.user.id, 'member')
    await removeMember(uctx, o.user.id)
    expect((await listWorkspaces(o.user.id)).some((w) => w.id === ctx.workspaceId)).toBe(false)
  })
  it('enforce the plan member limit', async () => {
    const { ctx } = await makeOwner()
    await invite(ctx, { email: `${Math.random().toString(36).slice(2)}@example.test`, role: 'viewer' })
    expect(await code(invite(ctx, { email: 'another@example.test', role: 'viewer' }))).toBe('PLAN_LIMIT')
  })
})

describe('account lifecycle', () => {
  it('deactivation stops keys and links, data stays, login reactivates', async () => {
    const o = await makeOwner()
    const b = await makeBucket(o.ctx)
    const obj = await put(o.ctx, b.slug, 'a.txt', 'a')
    const k = await createKey(o.ctx, { name: 'k', permission: 'read' })
    const l = await createLink(o.ctx, obj.id, { ttlSeconds: 600 })
    await deactivateAccount(o.user.id)
    expect(await code(redeemLink(l.token))).toBe('LINK_REVOKED')
    expect(await authenticateKey(k.key)).toBeNull()
    expect((await sql(`SELECT status FROM workspaces WHERE id = $1`, [o.ws.id]))[0].status).toBe('suspended')
    const stale = (await loadUserCtx(o.user.id, o.ws.id))!
    expect(await code(openObject(stale, obj.id))).toBe('WORKSPACE_SUSPENDED')
    expect(await code(login({ email: o.user.email, password: PASSWORD }, {}))).toBe('ACCOUNT_DEACTIVATED')
    await login({ email: o.user.email, password: PASSWORD, reactivate: true }, {})
    const again = await authenticateKey(k.key)
    expect(again?.status).toBe('active')
    expect((await getObject((await loadUserCtx(o.user.id, o.ws.id))!, obj.id)).state).toBe('available')
    const r = await redeemLink(l.token); await r.stream.cancel()
  })
  it('deletion removes the workspace, bytes, links and keys; blocked while others depend on you', async () => {
    const o = await makeOwner()
    const b = await makeBucket(o.ctx)
    const obj = await put(o.ctx, b.slug, 'a.txt', 'a')
    const l = await createLink(o.ctx, obj.id, { ttlSeconds: 600 })
    const k = await createKey(o.ctx, { name: 'k', permission: 'read' })
    const ctx = { ...o.ctx, limitsOverride: { members: 10 } }
    const m = await addMember(ctx, 'member')
    expect((await deletionPlan(o.user.id)).blocked.length).toBe(1)
    expect(await code(requestAccountDeletion(o.user.id, o.user.email))).toBe('LAST_OWNER')
    await changeRole(ctx, m.user.id, 'owner')
    expect((await deletionPlan(o.user.id)).willLeave.length).toBe(1)
    const solo = await makeOwner()
    const sb = await makeBucket(solo.ctx)
    const so = await put(solo.ctx, sb.slug, 's.txt', 's')
    const sl = await createLink(solo.ctx, so.id, { ttlSeconds: 600 })
    const sk = await createKey(solo.ctx, { name: 'k', permission: 'read' })
    await requestAccountDeletion(solo.user.id, solo.user.email)
    expect(await code(redeemLink(sl.token))).toBe('INVALID_SIGNATURE')
    expect(await authenticateKey(sk.key)).toBeNull()
    expect(await sql(`SELECT 1 FROM workspaces WHERE id = $1`, [solo.ws.id])).toEqual([])
    expect(await sql(`SELECT 1 FROM users WHERE id = $1`, [solo.user.id])).toEqual([])
    expect(await sql(`SELECT 1 FROM objects WHERE workspace_id = $1`, [solo.ws.id])).toEqual([])
    await requestAccountDeletion(o.user.id, o.user.email)
    expect((await listWorkspaces(m.user.id)).length).toBeGreaterThan(0)
    void l; void k
  })
})

describe('inbox, audit and usage series', () => {
  it('runs a support thread through reply, close and reopen', async () => {
    const { ctx } = await makeOwner()
    const id = await createThread(ctx, { subject: 'Question', body: 'How do links work?' })
    expect((await getThread(ctx, id)).messages.map((m) => m.authorType)).toEqual(['user', 'support'])
    await reply(ctx, id, 'Thanks')
    await setThreadStatus(ctx, id, 'closed')
    expect(await code(reply(ctx, id, 'more'))).toBe('INVALID_TRANSITION')
    await setThreadStatus(ctx, id, 'open')
    await reply(ctx, id, 'more')
    expect((await listThreads(ctx))[0]).toMatchObject({ status: 'open', messageCount: 4 })
    const other = await makeOwner()
    expect(await code(getThread(other.ctx, id))).toBe('NOT_FOUND')
  })
  it('records audit events with redaction and filters', async () => {
    const { ctx } = await makeOwner()
    const b = await makeBucket(ctx)
    const o = await put(ctx, b.slug, 'au.txt', 'a')
    await createKey(ctx, { name: 'k', permission: 'read' })
    const all = await listAudit(ctx.workspaceId, {})
    const actions = all.rows.map((r) => r.action)
    expect(actions).toEqual(expect.arrayContaining(['workspace.created', 'bucket.created', 'object.created', 'apikey.created']))
    expect(JSON.stringify(all.rows)).not.toMatch(/stw_live_/)
    expect((await listAudit(ctx.workspaceId, { resourceId: o.id })).rows.every((r) => r.resourceId === o.id)).toBe(true)
    expect((await listAudit(ctx.workspaceId, { action: 'object.*' })).rows.length).toBeGreaterThan(0)
    expect((await listAudit((await makeOwner()).ctx.workspaceId, { resourceId: o.id })).rows).toEqual([])
  })
  it('builds a dense series with carried-forward storage', async () => {
    const { ctx } = await makeOwner()
    const b = await makeBucket(ctx)
    await put(ctx, b.slug, 'u.txt', '12345')
    const s = await usageSeries(ctx.workspaceId, 7)
    expect(s.length).toBe(7)
    expect(s[6]).toMatchObject({ storedBytes: 5, objectCount: 1, uploads: 1 })
    expect(s[0]!.storedBytes).toBe(0)
  })
})
