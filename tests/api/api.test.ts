import { NextRequest } from 'next/server'
import { describe, expect, it } from 'vitest'
import { login } from '@/modules/identity'
import { createKey } from '@/modules/apikeys'
import { drain } from '@/modules/outbox'
import { openPublic } from '@/modules/objects/public'
import { makeOwner, makeBucket, PASSWORD, put, sha256, sql } from '../helpers'
import * as buckets from '@/app/api/v1/buckets/route'
import * as bucket from '@/app/api/v1/buckets/[id]/route'
import * as bucketObjects from '@/app/api/v1/buckets/[id]/objects/route'
import * as bucketUploads from '@/app/api/v1/buckets/[id]/uploads/route'
import * as uploadContent from '@/app/api/v1/uploads/[id]/content/route'
import * as uploadComplete from '@/app/api/v1/uploads/[id]/complete/route'
import * as objectRoute from '@/app/api/v1/objects/[id]/route'
import * as objectContent from '@/app/api/v1/objects/[id]/content/route'
import * as objectLinks from '@/app/api/v1/objects/[id]/links/route'
import * as objectPolicies from '@/app/api/v1/objects/[id]/policies/route'
import * as linkRoute from '@/app/api/v1/links/[id]/route'
import * as rulesRoute from '@/app/api/v1/lifecycle-rules/route'
import * as ruleDry from '@/app/api/v1/lifecycle-rules/[id]/dry-run/route'
import * as usageRoute from '@/app/api/v1/usage/route'
import * as auditRoute from '@/app/api/v1/audit-events/route'
import * as keysRoute from '@/app/api/v1/api-keys/route'
import * as webhooksRoute from '@/app/api/v1/webhooks/route'
import * as dl from '@/app/dl/[token]/route'
import * as pub from '@/app/pub/[bucket]/[...key]/route'
import * as health from '@/app/api/v1/health/route'
import * as ready from '@/app/api/v1/ready/route'

const BASE = 'http://localhost:3000'
type H = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>
async function call(h: H, method: string, path: string, opts: { key?: string; cookie?: string; origin?: string; body?: unknown; raw?: BodyInit; headers?: Record<string, string>; params?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) }
  if (opts.key) headers.authorization = `Bearer ${opts.key}`
  if (opts.cookie) headers.cookie = opts.cookie
  if (opts.origin) headers.origin = opts.origin
  let body: BodyInit | undefined = opts.raw
  if (opts.body !== undefined) { body = JSON.stringify(opts.body); headers['content-type'] = 'application/json' }
  const req = new NextRequest(`${BASE}${path}`, { method, headers, body, ...(body ? { duplex: 'half' } : {}) } as any)
  return h(req, { params: Promise.resolve(opts.params ?? {}) })
}
const j = async (r: Response) => (r.status === 204 ? null : await r.json())

async function setup() {
  const o = await makeOwner()
  const k = await createKey(o.ctx, { name: 'api', permission: 'admin' })
  return { ...o, key: k.key }
}

describe('REST API', () => {
  it('answers 401 problem+json without credentials and with a bad key', async () => {
    const r = await call(buckets.GET, 'GET', '/api/v1/buckets')
    expect(r.status).toBe(401)
    expect(r.headers.get('content-type')).toContain('application/problem+json')
    const p = await j(r)
    expect(p).toMatchObject({ status: 401, code: 'unauthenticated' })
    expect(p.request_id).toMatch(/^req_/)
    expect((await call(buckets.GET, 'GET', '/api/v1/buckets', { key: 'stw_live_aaaaaaaa_' + 'b'.repeat(32) })).status).toBe(401)
  })

  it('runs the whole upload, share and delete flow over HTTP', async () => {
    const { key, ctx: ctx0 } = await setup()
    const created = await call(buckets.POST, 'POST', '/api/v1/buckets', { key, body: { name: 'api-flow', visibility: 'private' } })
    expect(created.status).toBe(201)
    const b = await j(created)
    expect(b).toMatchObject({ name: 'api-flow', visibility: 'private' })
    // Unknown fields are rejected.
    expect((await call(buckets.POST, 'POST', '/api/v1/buckets', { key, body: { name: 'zzz-bucket', admin: true } })).status).toBe(422)
    expect((await call(buckets.POST, 'POST', '/api/v1/buckets', { key, body: { name: 'api-flow' } })).status).toBe(409)

    const data = Buffer.from('over the wire')
    const start = await call(bucketUploads.POST, 'POST', `/api/v1/buckets/${b.id}/uploads`, { key, params: { id: b.id }, body: { key: 'a/b.txt', size: data.length, content_type: 'text/plain', sha256: sha256(data), metadata: { source: 'test' } } })
    expect(start.status).toBe(201)
    const up = await j(start)
    expect(up.upload_url).toBe(`/api/v1/uploads/${up.upload_id}/content`)
    // Wrong length refused, right length accepted.
    expect((await call(uploadContent.PUT, 'PUT', up.upload_url, { key, params: { id: up.upload_id }, raw: data, headers: { 'content-length': '3' } })).status).toBe(422)
    const put1 = await call(uploadContent.PUT, 'PUT', up.upload_url, { key, params: { id: up.upload_id }, raw: data, headers: { 'content-length': String(data.length) } })
    expect(put1.status).toBe(200)
    // Not readable before completion.
    expect((await call(objectContent.GET, 'GET', `/api/v1/objects/${up.object_id}/content`, { key, params: { id: up.object_id } })).status).toBe(409)
    const done = await call(uploadComplete.POST, 'POST', `/api/v1/uploads/${up.upload_id}/complete`, { key, params: { id: up.upload_id } })
    expect(done.status).toBe(202)
    expect((await j(done)).state).toBe('verifying')
    expect((await call(uploadComplete.POST, 'POST', `/api/v1/uploads/${up.upload_id}/complete`, { key, params: { id: up.upload_id } })).status).toBe(409)
    await drain(50)
    const meta = await call(objectRoute.GET, 'GET', `/api/v1/objects/${up.object_id}`, { key, params: { id: up.object_id } })
    const m = await j(meta)
    expect(m).toMatchObject({ state: 'available', size_bytes: data.length, metadata: { source: 'test' } })
    expect(meta.headers.get('etag')).toBe(`"${m.version}"`)
    expect(JSON.stringify(m)).not.toContain('storage_key')

    const dlr = await call(objectContent.GET, 'GET', `/api/v1/objects/${up.object_id}/content`, { key, params: { id: up.object_id }, headers: { range: 'bytes=0-3' } })
    expect(dlr.status).toBe(206)
    expect(await dlr.text()).toBe('over')
    expect(dlr.headers.get('content-range')).toBe(`bytes 0-3/${data.length}`)
    expect(dlr.headers.get('x-content-type-options')).toBe('nosniff')

    // Conditional update.
    const stale = await call(objectRoute.PATCH, 'PATCH', `/api/v1/objects/${up.object_id}`, { key, params: { id: up.object_id }, headers: { 'if-match': '"1"' }, body: { tags: ['x'] } })
    expect(stale.status).toBe(412)
    const ok = await call(objectRoute.PATCH, 'PATCH', `/api/v1/objects/${up.object_id}`, { key, params: { id: up.object_id }, headers: { 'if-match': meta.headers.get('etag')! }, body: { tags: ['x'] } })
    expect(ok.status).toBe(200)

    // Listing.
    const list = await j(await call(bucketObjects.GET, 'GET', `/api/v1/buckets/${b.id}/objects`, { key, params: { id: b.id } }))
    expect(list.common_prefixes).toEqual([{ prefix: 'a/', object_count: 1, total_bytes: data.length }])
    const inner = await j(await call(bucketObjects.GET, 'GET', `/api/v1/buckets/${b.id}/objects?prefix=a/`, { key, params: { id: b.id } }))
    expect(inner.data.map((o: any) => o.key)).toEqual(['a/b.txt'])

    // Signed link, redeemed on the delivery route with no credentials.
    const link = await call(objectLinks.POST, 'POST', `/api/v1/objects/${up.object_id}/links`, { key, params: { id: up.object_id }, body: { ttl_seconds: 120, max_downloads: 1 } })
    expect(link.status).toBe(201)
    const l = await j(link)
    const token = l.url.split('/s/')[1]
    const got = await call(dl.GET, 'GET', `/dl/${token}`, { params: { token } })
    expect(got.status).toBe(200)
    expect(await got.text()).toBe('over the wire')
    expect(got.headers.get('content-disposition')).toContain('attachment')
    expect(got.headers.get('content-security-policy')).toContain('sandbox')
    const again = await call(dl.GET, 'GET', `/dl/${token}`, { params: { token } })
    expect(again.status).toBe(410)
    expect((await j(again)).code).toBe('link_expired')
    expect((await call(dl.GET, 'GET', `/dl/${token.slice(0, -2)}xx`, { params: { token: token.slice(0, -2) + 'xx' } })).status).toBe(403)
    // Revoke.
    const l2 = await j(await call(objectLinks.POST, 'POST', `/api/v1/objects/${up.object_id}/links`, { key, params: { id: up.object_id }, body: { ttl_seconds: 120 } }))
    expect((await call(linkRoute.DELETE, 'DELETE', `/api/v1/links/${l2.id}`, { key, params: { id: l2.id } })).status).toBe(204)
    expect((await call(dl.GET, 'GET', `/dl/${l2.url.split('/s/')[1]}`, { params: { token: l2.url.split('/s/')[1] } })).status).toBe(410)

    // Delete and 404 afterwards for reads of content.
    expect((await call(objectRoute.DELETE, 'DELETE', `/api/v1/objects/${up.object_id}`, { key, params: { id: up.object_id } })).status).toBe(204)
    expect((await call(objectContent.GET, 'GET', `/api/v1/objects/${up.object_id}/content`, { key, params: { id: up.object_id } })).status).toBe(409)
    // Bucket delete needs force while it still holds a live object.
    await put(ctx0, 'api-flow', 'still-here.txt', 'x')
    expect((await call(bucket.DELETE, 'DELETE', `/api/v1/buckets/${b.id}`, { key, params: { id: b.id } })).status).toBe(409)
    expect((await call(bucket.DELETE, 'DELETE', `/api/v1/buckets/${b.id}?force=true`, { key, params: { id: b.id } })).status).toBe(204)
  })

  it('accepts small multipart uploads and enforces their limits', async () => {
    const { key, ctx } = await setup()
    const b = await makeBucket(ctx)
    const fd = new FormData()
    fd.set('file', new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])], 'logo.png', { type: 'image/png' }))
    fd.set('key', 'brand/logo.png')
    const r = await call(bucketObjects.POST, 'POST', `/api/v1/buckets/${b.id}/objects`, { key, params: { id: b.id }, raw: fd })
    expect(r.status).toBe(201)
    expect(await j(r)).toMatchObject({ key: 'brand/logo.png', state: 'available', content_type: 'image/png' })
    const bad = new FormData()
    bad.set('file', new File(['not png'], 'x.png', { type: 'image/png' }))
    expect((await call(bucketObjects.POST, 'POST', `/api/v1/buckets/${b.id}/objects`, { key, params: { id: b.id }, raw: bad })).status).toBe(415)
    expect((await call(bucketObjects.POST, 'POST', `/api/v1/buckets/${b.id}/objects`, { key, params: { id: b.id }, body: {} })).status).toBe(422)
  })

  it('isolates workspaces: another workspace gets 404, never 403', async () => {
    const a = await setup(), b = await setup()
    const bkt = await makeBucket(a.ctx)
    const o = await put(a.ctx, bkt.slug, 'x.txt', 'x')
    expect((await call(bucket.GET, 'GET', `/api/v1/buckets/${bkt.id}`, { key: b.key, params: { id: bkt.id } })).status).toBe(404)
    expect((await call(objectRoute.GET, 'GET', `/api/v1/objects/${o.id}`, { key: b.key, params: { id: o.id } })).status).toBe(404)
    expect((await call(objectLinks.POST, 'POST', `/api/v1/objects/${o.id}/links`, { key: b.key, params: { id: o.id }, body: { ttl_seconds: 60 } })).status).toBe(404)
    expect((await call(objectPolicies.GET, 'GET', `/api/v1/objects/${o.id}/policies`, { key: b.key, params: { id: o.id } })).status).toBe(404)
  })

  it('restricts keys by permission and bucket', async () => {
    const { ctx } = await setup()
    const a = await makeBucket(ctx), c = await makeBucket(ctx)
    const ro = (await createKey(ctx, { name: 'ro', permission: 'read', bucketIds: [a.id] })).key
    const list = await j(await call(buckets.GET, 'GET', '/api/v1/buckets', { key: ro }))
    expect(list.data.map((x: any) => x.id)).toEqual([a.id])
    expect((await call(bucket.GET, 'GET', `/api/v1/buckets/${c.id}`, { key: ro, params: { id: c.id } })).status).toBe(404)
    expect((await call(buckets.POST, 'POST', '/api/v1/buckets', { key: ro, body: { name: 'nope-bucket' } })).status).toBe(403)
    expect((await call(keysRoute.GET, 'GET', '/api/v1/api-keys', { key: ro })).status).toBe(403)
  })

  it('protects cookie sessions with a same-origin check but not Bearer keys', async () => {
    const { user, key } = await setup()
    const s = await login({ email: user.email, password: PASSWORD }, {})
    const cookie = `stow_session=${s.sessionToken}`
    expect((await call(buckets.GET, 'GET', '/api/v1/buckets', { cookie })).status).toBe(200)
    expect((await call(buckets.POST, 'POST', '/api/v1/buckets', { cookie, origin: 'https://evil.example', body: { name: 'csrf-bucket' } })).status).toBe(403)
    expect((await call(buckets.POST, 'POST', '/api/v1/buckets', { cookie, origin: BASE, body: { name: 'csrf-bucket' } })).status).toBe(201)
    expect((await call(buckets.POST, 'POST', '/api/v1/buckets', { key, origin: 'https://evil.example', body: { name: 'bearer-bucket' } })).status).toBe(201)
  })

  it('serves usage, audit, rules and webhooks with the right shapes', async () => {
    const { key, ctx, user } = await setup()
    const b = await makeBucket(ctx)
    await put(ctx, b.slug, 'u.txt', 'abc')
    const usage = await j(await call(usageRoute.GET, 'GET', '/api/v1/usage', { key }))
    expect(usage.meters.find((m: any) => m.metric === 'storage')).toMatchObject({ used: 3 })
    expect(usage.meters.find((m: any) => m.metric === 'api_calls').used).toBeGreaterThan(0)
    expect((await call(auditRoute.GET, 'GET', '/api/v1/audit-events', { key })).status).toBe(403)
    const cookie = `stow_session=${(await login({ email: user.email, password: PASSWORD }, {})).sessionToken}`
    const audit = await call(auditRoute.GET, 'GET', '/api/v1/audit-events?action=object.*', { cookie })
    expect(audit.status).toBe(200)
    expect((await j(audit)).data[0].action).toBe('object.created')
    const rule = await j(await call(rulesRoute.POST, 'POST', '/api/v1/lifecycle-rules', { key, body: { name: 'tmp', bucket: b.slug, prefix: 'tmp/', min_age_seconds: 3600 } }))
    expect(rule).toMatchObject({ enabled: false, prefix: 'tmp/' })
    const dry = await j(await call(ruleDry.POST, 'POST', `/api/v1/lifecycle-rules/${rule.id}/dry-run`, { key, params: { id: rule.id } }))
    expect(dry).toEqual({ matched: 0, matched_bytes: 0, sample: [] })
    const hook = await call(webhooksRoute.POST, 'POST', '/api/v1/webhooks', { key, body: { url: 'http://127.0.0.1:9/h', events: ['object.created'] } })
    expect(hook.status).toBe(403)  // keys cannot manage webhooks
  })

  it('meters API calls against the monthly quota', async () => {
    const { key, ws } = await setup()
    await sql(`UPDATE workspaces SET limits_override = '{"apiCalls":3}' WHERE id = $1`, [ws.id])
    for (let i = 0; i < 3; i++) await call(buckets.GET, 'GET', '/api/v1/buckets', { key })
    const over = await call(buckets.GET, 'GET', '/api/v1/buckets', { key })
    expect(over.status).toBe(402)
    expect((await j(over)).code).toBe('quota_exceeded')
  })

  it('serves public-read buckets anonymously and keeps private ones closed', async () => {
    const { ctx } = await setup()
    const pubB = await makeBucket(ctx, { visibility: 'public_read' }), priv = await makeBucket(ctx)
    await put(ctx, pubB.slug, 'site/hello.txt', 'hi there')
    await put(ctx, priv.slug, 'site/hello.txt', 'secret')
    const ok = await call(pub.GET, 'GET', `/pub/${pubB.id}/site/hello.txt`, { params: { bucket: pubB.id, key: ['site', 'hello.txt'] as any } })
    expect(ok.status).toBe(200)
    expect(await ok.text()).toBe('hi there')
    expect((await call(pub.GET, 'GET', `/pub/${priv.id}/site/hello.txt`, { params: { bucket: priv.id, key: ['site', 'hello.txt'] as any } })).status).toBe(404)
    await expect(openPublic(pubB.id, 'nope.txt')).rejects.toThrow()
  })

  it('exposes health and readiness probes', async () => {
    expect((await health.GET()).status).toBe(200)
    const r = await ready.GET()
    expect(r.status).toBe(200)
    expect(await r.json()).toMatchObject({ status: 'ready', checks: { database: true, storage: true } })
  })
})
