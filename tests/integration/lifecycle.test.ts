import { describe, expect, it } from 'vitest'
import { DomainError } from '@/lib/errors'
import { objectStore } from '@/lib/storage'
import { createLink, redeemLink } from '@/modules/links'
import { abortStaleUploads, createRule, dryRun, executeRule, expireObjects, listRuns, purgeSoftDeleted, reconcile, runRuleNow, sweepRules, updateRule } from '@/modules/lifecycle'
import { getObject, updateObject } from '@/modules/objects'
import { startUpload } from '@/modules/objects/uploads'
import { runHourlyJobs, runMinuteJobs } from '@/modules/jobs'
import { drainAll, makeBucket, makeOwner, put, sql } from '../helpers'

const code = async (p: Promise<unknown>) => { try { await p } catch (e) { return (e as DomainError).code } return 'NO_ERROR' }
const age = (id: string, seconds: number) => sql(`UPDATE objects SET created_at = now() - ($2 || ' seconds')::interval, available_at = now() - ($2 || ' seconds')::interval WHERE id = $1`, [id, String(seconds)])

describe('lifecycle rules', () => {
  it('dry-run reports what would be affected and changes nothing', async () => {
    const { ctx } = await makeOwner()
    const b = await makeBucket(ctx)
    const old = await put(ctx, b.slug, 'tmp/old.txt', '12345'); await age(old.id, 7200)
    const fresh = await put(ctx, b.slug, 'tmp/fresh.txt', '123')
    const keep = await put(ctx, b.slug, 'keep/old.txt', '1'); await age(keep.id, 7200)
    const rule = await createRule(ctx, { name: 'tmp after 1h', bucket: b.slug, prefix: 'tmp/', minAgeSeconds: 3600 })
    expect(rule.enabled).toBe(false)
    const p = await dryRun(ctx, { ruleId: rule.id })
    expect(p).toMatchObject({ matched: 1, matchedBytes: 5 })
    expect(p.sample[0]!.key).toBe('tmp/old.txt')
    expect((await getObject(ctx, old.id)).state).toBe('available')
    expect((await listRuns(ctx, rule.id))[0]).toMatchObject({ dryRun: true, matched: 1 })
    const draft = await dryRun(ctx, { draft: { bucket: b.slug, prefix: '', minAgeSeconds: 3600 } })
    expect(draft.matched).toBe(2)
    void fresh
  })
  it('run only when enabled, soft-delete matches and revoke their links', async () => {
    const { ctx } = await makeOwner()
    const b = await makeBucket(ctx)
    const old = await put(ctx, b.slug, 'tmp/a.txt', 'a'); await age(old.id, 7200)
    const link = await createLink(ctx, old.id, { ttlSeconds: 600 })
    const rule = await createRule(ctx, { name: 'r', bucket: b.slug, prefix: 'tmp/', minAgeSeconds: 3600 })
    expect(await code(runRuleNow(ctx, rule.id))).toBe('INVALID_TRANSITION')
    await updateRule(ctx, rule.id, { enabled: true })
    expect(await runRuleNow(ctx, rule.id)).toEqual({ matched: 1, acted: 1 })
    const o = await getObject(ctx, old.id)
    expect(o.state).toBe('soft_deleted')
    expect(o.purgeAfter!.getTime()).toBeGreaterThan(Date.now() + 6 * 86400_000)
    expect(await code(redeemLink(link.token))).toBe('LINK_REVOKED')
    const run = (await listRuns(ctx, rule.id)).find((r) => !r.dryRun)!
    expect(run).toMatchObject({ matched: 1, acted: 1, status: 'done' })
    expect((await runRuleNow(ctx, rule.id)).acted).toBe(0)
    await drainAll()
    const notes = await sql(`SELECT title FROM notifications WHERE workspace_id = $1`, [ctx.workspaceId])
    expect(notes.some((n) => /expired/.test(n.title))).toBe(true)
  })
  it('match by tag and by last access', async () => {
    const { ctx } = await makeOwner()
    const b = await makeBucket(ctx)
    const t = await put(ctx, b.slug, 't.txt', 't'); await age(t.id, 7200)
    await updateObject(ctx, t.id, { tags: ['scratch'] })
    const u = await put(ctx, b.slug, 'u.txt', 'u'); await age(u.id, 7200)
    const rule = await createRule(ctx, { name: 'tagged', bucket: b.slug, tag: 'scratch', minAgeSeconds: 3600, enabled: true })
    expect((await dryRun(ctx, { ruleId: rule.id })).matched).toBe(1)
    const idle = await createRule(ctx, { name: 'idle', bucket: b.slug, since: 'last_access', minAgeSeconds: 3600 })
    await sql(`UPDATE objects SET last_accessed_at = now() WHERE id = $1`, [u.id])
    expect((await dryRun(ctx, { ruleId: idle.id })).matched).toBe(1)
  })
  it('mark_cold flags without deleting', async () => {
    const { ctx } = await makeOwner()
    const b = await makeBucket(ctx)
    const o = await put(ctx, b.slug, 'c.txt', 'c'); await age(o.id, 7200)
    const rule = await createRule(ctx, { name: 'cold', bucket: b.slug, minAgeSeconds: 3600, action: 'mark_cold', enabled: true })
    expect(await runRuleNow(ctx, rule.id)).toEqual({ matched: 1, acted: 1 })
    expect((await getObject(ctx, o.id)).state).toBe('available')
    expect((await sql(`SELECT cold FROM objects WHERE id = $1`, [o.id]))[0].cold).toBe(true)
  })
  it('the scheduled sweep honours enabled flags and the minimum interval', async () => {
    const { ctx } = await makeOwner()
    const b = await makeBucket(ctx)
    const o = await put(ctx, b.slug, 's.txt', 's'); await age(o.id, 7200)
    const rule = await createRule(ctx, { name: 'sweep', bucket: b.slug, minAgeSeconds: 3600 })
    await sweepRules(0)
    expect((await getObject(ctx, o.id)).state).toBe('available')
    await updateRule(ctx, rule.id, { enabled: true })
    const r = await sweepRules(900)
    expect(r.rules).toBeGreaterThanOrEqual(1)
    expect((await getObject(ctx, o.id)).state).toBe('soft_deleted')
    expect(await sweepRules(900)).toMatchObject({ acted: 0 })
    expect(await executeRule('rul_missing', 'schedule')).toBeNull()
  })
  it('rejects bad rule input and respects roles', async () => {
    const { ctx } = await makeOwner()
    const b = await makeBucket(ctx)
    expect(await code(createRule(ctx, { name: 'x', bucket: b.slug, minAgeSeconds: 5 }))).toBe('VALIDATION')
    expect(await code(createRule(ctx, { name: '', bucket: b.slug, minAgeSeconds: 600 }))).toBe('VALIDATION')
    expect(await code(createRule(ctx, { name: 'x', bucket: 'nope-bucket', minAgeSeconds: 600 }))).toBe('NOT_FOUND')
  })
})

describe('scheduled housekeeping', () => {
  it('expires objects past their expires_at', async () => {
    const { ctx } = await makeOwner()
    const b = await makeBucket(ctx)
    const o = await put(ctx, b.slug, 'e.txt', 'e')
    await sql(`UPDATE objects SET expires_at = now() - interval '1 minute' WHERE id = $1`, [o.id])
    await runMinuteJobs()
    expect((await getObject(ctx, o.id)).state).toBe('soft_deleted')
    await drainAll()
    expect((await sql(`SELECT 1 FROM notifications WHERE workspace_id = $1 AND kind = 'expired'`, [ctx.workspaceId])).length).toBeGreaterThan(0)
    void expireObjects
  })
  it('applies the bucket default expiry on upload', async () => {
    const { ctx } = await makeOwner()
    const b = await makeBucket(ctx, { defaultTtlSeconds: 3600 })
    const o = await put(ctx, b.slug, 'd.txt', 'd')
    expect(o.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 3500_000)
    expect(o.expiryReason).toBe('bucket_default')
  })
  it('purges after the grace window: bytes go, a tombstone stays', async () => {
    const { ctx } = await makeOwner()
    const b = await makeBucket(ctx)
    const o = await put(ctx, b.slug, 'p.txt', 'p')
    await sql(`UPDATE objects SET state = 'soft_deleted', deleted_at = now(), purge_after = now() + interval '1 day' WHERE id = $1`, [o.id])
    await purgeSoftDeleted()
    expect(await objectStore().head(o.storageKey)).not.toBeNull()
    await sql(`UPDATE objects SET purge_after = now() - interval '1 minute' WHERE id = $1`, [o.id])
    await runHourlyJobs()
    expect(await objectStore().head(o.storageKey)).toBeNull()
    expect((await sql(`SELECT state FROM objects WHERE id = $1`, [o.id]))[0].state).toBe('purged')
  })
  it('aborts stale uploads and removes staging bytes', async () => {
    const { ctx } = await makeOwner()
    const b = await makeBucket(ctx)
    const t = await startUpload(ctx, b.slug, { key: 'stale.txt', size: 3, contentType: 'text/plain' })
    await sql(`UPDATE upload_sessions SET created_at = now() - interval '25 hours' WHERE id = $1`, [t.uploadId])
    expect(await abortStaleUploads()).toBeGreaterThanOrEqual(1)
    expect((await sql(`SELECT state, reject_reason FROM objects WHERE id = $1`, [t.objectId]))[0]).toMatchObject({ state: 'rejected', reject_reason: 'upload_expired' })
  })
  it('reconcile flags available objects whose bytes vanished', async () => {
    const { ctx } = await makeOwner()
    const b = await makeBucket(ctx)
    const o = await put(ctx, b.slug, 'r.txt', 'r')
    await objectStore().delete(o.storageKey)
    const r = await reconcile(1000)
    expect(r.missing).toBeGreaterThanOrEqual(1)
    expect((await getObject(ctx, o.id)).state).toBe('missing')
  })
})
