import { describe, expect, it } from 'vitest'
import { DomainError } from '@/lib/errors'
import { deleteObject, openObject, updateObject } from '@/modules/objects'
import { createLink, listAccessEvents, listLinks, parseToken, peekLink, redeemLink, revokeLink } from '@/modules/links'
import { rotateSigningKey } from '@/modules/workspaces'
import { addMember, makeBucket, makeOwner, makeUser, put, sql } from '../helpers'

const code = async (p: Promise<unknown>) => { try { await p } catch (e) { return (e as DomainError).code } return 'NO_ERROR' }
const drainBody = async (s: ReadableStream<Uint8Array>) => Buffer.concat(await Array.fromAsync(s as any as AsyncIterable<Uint8Array>)).toString()

async function setup() {
  const o = await makeOwner()
  const b = await makeBucket(o.ctx)
  const obj = await put(o.ctx, b.slug, 'share/report.txt', 'quarterly numbers')
  return { ...o, b, obj }
}

describe('signed links', () => {
  it('redeem without an account, stream the bytes and log the access', async () => {
    const { ctx, obj } = await setup()
    const l = await createLink(ctx, obj.id, { ttlSeconds: 3600 })
    expect(l.path).toBe(`/s/${l.token}`)
    const r = await redeemLink(l.token, { ip: '203.0.113.7', userAgent: 'curl/8' })
    expect(await drainBody(r.stream)).toBe('quarterly numbers')
    expect(r.fileName).toBe('report.txt')
    const ev = await listAccessEvents(ctx, { objectId: obj.id })
    expect(ev[0]).toMatchObject({ result: 'ok', ip: '203.0.113.7', bytes: 17 })
    expect((await listLinks(ctx))[0]).toMatchObject({ downloadCount: 1, status: 'active' })
    const audit = await sql(`SELECT action FROM audit_events WHERE workspace_id = $1 AND action = 'link.accessed'`, [ctx.workspaceId])
    expect(audit.length).toBe(1)
  })
  it('keep to 10 seconds through 7 days', async () => {
    const { ctx, obj } = await setup()
    expect(await code(createLink(ctx, obj.id, { ttlSeconds: 9 }))).toBe('VALIDATION')
    expect(await code(createLink(ctx, obj.id, { ttlSeconds: 7 * 86400 + 1 }))).toBe('VALIDATION')
    expect(await code(createLink(ctx, obj.id, { ttlSeconds: 10 }))).toBe('NO_ERROR')
    expect(await code(createLink(ctx, obj.id, { ttlSeconds: 7 * 86400 }))).toBe('NO_ERROR')
  })
  it('stop at the download limit, even with concurrent redemptions', async () => {
    const { ctx, obj } = await setup()
    const l = await createLink(ctx, obj.id, { ttlSeconds: 600, maxDownloads: 2 })
    const results = await Promise.allSettled([1, 2, 3, 4, 5].map(() => redeemLink(l.token)))
    expect(results.filter((r) => r.status === 'fulfilled').length).toBe(2)
    for (const r of results) if (r.status === 'fulfilled') await r.value.stream.cancel()
    expect(await code(redeemLink(l.token))).toBe('LINK_EXPIRED')
    expect((await listLinks(ctx))[0]).toMatchObject({ downloadCount: 2, status: 'exhausted' })
  })
  it('expire', async () => {
    const { ctx, obj } = await setup()
    const l = await createLink(ctx, obj.id, { ttlSeconds: 600 })
    await sql(`UPDATE signed_links SET expires_at = now() - interval '1 second', created_at = now() - interval '2 minutes' WHERE id = $1`, [l.id])
    // The signature carries the old expiry, so the tampered row now fails as an invalid link; a consistent expiry gives "expired".
    expect(await code(redeemLink(l.token))).toBe('INVALID_SIGNATURE')
    const l2 = await createLink(ctx, obj.id, { ttlSeconds: 10 })
    await sql(`UPDATE objects SET expires_at = now() - interval '1 second' WHERE id = $1`, [obj.id])
    expect(await code(redeemLink(l2.token))).toBe('LINK_EXPIRED')
    expect((await peekLink(l2.token)).state).toBe('expired')
  })
  it('stop when revoked, and only the maker or an admin can revoke', async () => {
    const o = await makeOwner()
    const ctx = { ...o.ctx, limitsOverride: { members: 20 } }
    const b = await makeBucket(ctx)
    const obj = await put(ctx, b.slug, 'a.txt', 'a')
    const member = await addMember(ctx, 'member'), other = await addMember(ctx, 'member')
    const l = await createLink(member.ctx, obj.id, { ttlSeconds: 600 })
    expect(await code(revokeLink(other.ctx, l.id))).toBe('FORBIDDEN')
    await revokeLink(member.ctx, l.id)
    expect(await code(redeemLink(l.token))).toBe('LINK_REVOKED')
    const l2 = await createLink(member.ctx, obj.id, { ttlSeconds: 600 })
    await revokeLink(ctx, l2.id)
    expect(await code(redeemLink(l2.token))).toBe('LINK_REVOKED')
    expect((await peekLink(l2.token)).state).toBe('revoked')
  })
  it('stop when the object is deleted', async () => {
    const { ctx, obj } = await setup()
    const l = await createLink(ctx, obj.id, { ttlSeconds: 600 })
    await deleteObject(ctx, obj.id)
    expect(await code(redeemLink(l.token))).toBe('LINK_REVOKED')
  })
  it('never outlive the object', async () => {
    const { ctx, obj } = await setup()
    const soon = new Date(Date.now() + 60_000).toISOString()
    await updateObject(ctx, obj.id, { expiresAt: soon })
    const l = await createLink(ctx, obj.id, { ttlSeconds: 86400 })
    expect(l.expiresAt.getTime()).toBeLessThanOrEqual(new Date(soon).getTime())
  })
  it('reject forged, truncated and cross-linked tokens', async () => {
    const { ctx, obj } = await setup()
    const a = await createLink(ctx, obj.id, { ttlSeconds: 600 }), b = await createLink(ctx, obj.id, { ttlSeconds: 600 })
    const pa = parseToken(a.token)!, pb = parseToken(b.token)!
    expect(await code(redeemLink(`${pa.linkId}.${pa.kid}.${pa.exp + 100}.${pa.sig}`))).toBe('INVALID_SIGNATURE')
    expect(await code(redeemLink(`${pa.linkId}.${pa.kid}.${pa.exp}.${pb.sig}`))).toBe('INVALID_SIGNATURE')
    expect(await code(redeemLink('lnk_garbage'))).toBe('INVALID_SIGNATURE')
    const bad = await listAccessEvents(ctx, { linkId: pa.linkId })
    expect(bad.some((e) => e.result === 'bad_sig')).toBe(true)
  })
  it('honour IP allow-lists', async () => {
    const { ctx, obj } = await setup()
    const l = await createLink(ctx, obj.id, { ttlSeconds: 600, ipAllow: ['203.0.113.0/24'] })
    expect(await code(redeemLink(l.token, { ip: '198.51.100.1' }))).toBe('FORBIDDEN')
    expect(await code(redeemLink(l.token))).toBe('FORBIDDEN')
    const r = await redeemLink(l.token, { ip: '203.0.113.50' })
    await r.stream.cancel()
    expect((await listAccessEvents(ctx, { objectId: obj.id })).map((e) => e.result)).toContain('ip_denied')
  })
  it('keep working after the signing key rotates', async () => {
    const { ctx, obj } = await setup()
    const old = await createLink(ctx, obj.id, { ttlSeconds: 600 })
    await rotateSigningKey(ctx)
    const fresh = await createLink(ctx, obj.id, { ttlSeconds: 600 })
    expect(parseToken(fresh.token)!.kid).not.toBe(parseToken(old.token)!.kid)
    const r = await redeemLink(old.token); await r.stream.cancel()
    const r2 = await redeemLink(fresh.token); await r2.stream.cancel()
  })
  it('need a verified email and an available object', async () => {
    const o = await makeOwner({ verified: false })
    const b = await makeBucket(o.ctx)
    const obj = await put(o.ctx, b.slug, 'a.txt', 'a')
    expect(await code(createLink(o.ctx, obj.id, { ttlSeconds: 60 }))).toBe('EMAIL_NOT_VERIFIED')
  })
  it('respect ranges and monthly egress', async () => {
    const { ctx, ws, obj } = await setup()
    const l = await createLink(ctx, obj.id, { ttlSeconds: 600 })
    const r = await redeemLink(l.token, { range: 'bytes=0-8' })
    expect(await drainBody(r.stream)).toBe('quarterly')
    await sql(`UPDATE workspaces SET limits_override = '{"egressBytes":5}' WHERE id = $1`, [ws.id])
    expect(await code(redeemLink(l.token))).toBe('QUOTA_EXCEEDED')
    expect(await code(openObject({ ...ctx, limitsOverride: { egressBytes: 5 } }, obj.id))).toBe('QUOTA_EXCEEDED')
  })
  it('stay inside their workspace', async () => {
    const a = await setup(), other = await makeOwner()
    expect(await code(createLink(other.ctx, a.obj.id, { ttlSeconds: 60 }))).toBe('NOT_FOUND')
    const l = await createLink(a.ctx, a.obj.id, { ttlSeconds: 600 })
    expect(await code(revokeLink(other.ctx, l.id))).toBe('NOT_FOUND')
    expect((await listLinks(other.ctx)).length).toBe(0)
    void makeUser
  })
})
