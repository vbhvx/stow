import { createHmac, timingSafeEqual } from 'node:crypto'
import { isIP } from 'node:net'
import { newId } from '@/lib/ids'
import { tx as withDb } from '@/lib/db'
import { decrypt } from '@/lib/crypto'
import { DomainError, type ErrorCode } from '@/lib/errors'
import { append } from '../audit'
import { principalId, principalType, roleCan, type Ctx } from '../workspaces/rbac'
import { auditCtx, need, requireActive } from '../workspaces/guard'
import { authorize, toRef } from '../policies'
import { enqueue } from '../outbox'
import { assertEgressAvailable } from '../usage'
import { loadObject, mapObject, SELECT_OBJECT, streamObject, type ObjectRow, type OpenedObject } from '../objects'
import type { PlanKey } from '../plans'

export const MIN_TTL_SECONDS = 10
export const MAX_TTL_SECONDS = 7 * 86_400

const b64 = (b: Buffer) => b.toString('base64url')
const sign = (secret: string, linkId: string, kid: string, exp: number) => b64(createHmac('sha256', secret).update(`${linkId}.${kid}.${exp}`).digest())

export const makeToken = (secret: string, linkId: string, kid: string, exp: number) => `${linkId}.${kid}.${exp}.${sign(secret, linkId, kid, exp)}`

export function parseToken(token: string): { linkId: string; kid: string; exp: number; sig: string } | null {
  const m = /^(lnk_[0-9A-Z]{26})\.(k_[A-Za-z0-9_-]{6,12})\.(\d{9,12})\.([A-Za-z0-9_-]{43})$/.exec(token)
  return m ? { linkId: m[1]!, kid: m[2]!, exp: Number(m[3]), sig: m[4]! } : null
}

const sigOk = (secret: string, p: { linkId: string; kid: string; exp: number; sig: string }) => {
  const a = Buffer.from(sign(secret, p.linkId, p.kid, p.exp)), b = Buffer.from(p.sig)
  return a.length === b.length && timingSafeEqual(a, b)
}

// ------------------------------------------------------------------ IP allow-lists

function ipv4ToInt(ip: string) { return ip.split('.').reduce((a, o) => (a << 8) + Number(o), 0) >>> 0 }

export function ipMatches(ip: string, rule: string): boolean {
  const clean = ip.replace(/^::ffff:/, '')
  if (!rule.includes('/')) return clean === rule
  const [net, bitsRaw] = rule.split('/')
  const bits = Number(bitsRaw)
  if (isIP(net!) !== 4 || isIP(clean) !== 4 || !(bits >= 0 && bits <= 32)) return false
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0
  return (ipv4ToInt(clean) & mask) === (ipv4ToInt(net!) & mask)
}

function validateIpAllow(list: unknown): string[] | null {
  if (list == null) return null
  if (!Array.isArray(list)) throw new DomainError('VALIDATION', 'ip_allow must be a list.', { field: 'ipAllow' })
  const out = list.map((x) => String(x).trim()).filter(Boolean)
  if (out.length > 20) throw new DomainError('VALIDATION', 'At most 20 allowed addresses.', { field: 'ipAllow' })
  for (const r of out) {
    const [net, bits] = r.split('/')
    if (!isIP(net!) || (bits !== undefined && (isIP(net!) !== 4 || !/^\d{1,2}$/.test(bits) || Number(bits) > 32))) throw new DomainError('VALIDATION', `"${r}" is not an IP address or IPv4 range.`, { field: 'ipAllow' })
  }
  return out.length ? out : null
}

// ------------------------------------------------------------------ create, list, revoke

export interface LinkRow {
  id: string; objectId: string; objectKey: string; bucketSlug: string; label: string | null; expiresAt: Date; maxDownloads: number | null; downloadCount: number
  disposition: 'attachment' | 'inline'; ipAllow: string[] | null; revokedAt: Date | null; createdAt: Date; createdBy: string
  status: 'active' | 'expired' | 'revoked' | 'exhausted' | 'object_gone'
}

const linkStatus = (r: any, now = Date.now()): LinkRow['status'] => {
  if (r.revoked_at) return 'revoked'
  if (r.object_state !== 'available') return 'object_gone'
  const exp = Math.min(new Date(r.expires_at).getTime(), r.object_expires_at ? new Date(r.object_expires_at).getTime() : Infinity)
  if (exp <= now) return 'expired'
  if (r.max_downloads != null && r.download_count >= r.max_downloads) return 'exhausted'
  return 'active'
}

const LINK_SELECT = `SELECT l.*, o.key AS object_key, o.state AS object_state, o.expires_at AS object_expires_at, b.slug AS bucket_slug FROM signed_links l JOIN objects o ON o.id = l.object_id JOIN buckets b ON b.id = o.bucket_id`

const mapLink = (r: any): LinkRow => ({
  id: r.id, objectId: r.object_id, objectKey: r.object_key, bucketSlug: r.bucket_slug, label: r.label, expiresAt: r.expires_at, maxDownloads: r.max_downloads, downloadCount: r.download_count,
  disposition: r.disposition, ipAllow: r.ip_allow, revokedAt: r.revoked_at, createdAt: r.created_at, createdBy: r.created_by, status: linkStatus(r),
})

export interface CreateLinkInput { ttlSeconds: number; maxDownloads?: number | null; disposition?: 'attachment' | 'inline'; ipAllow?: unknown; label?: string | null }

export async function createLink(ctx: Ctx, objectId: string, input: CreateLinkInput) {
  need(ctx, 'link.create')
  requireActive(ctx)
  if (!Number.isInteger(input.ttlSeconds) || input.ttlSeconds < MIN_TTL_SECONDS || input.ttlSeconds > MAX_TTL_SECONDS) {
    throw new DomainError('VALIDATION', 'A link lasts between 10 seconds and 7 days.', { field: 'ttlSeconds', min: MIN_TTL_SECONDS, max: MAX_TTL_SECONDS })
  }
  if (input.maxDownloads != null && (!Number.isInteger(input.maxDownloads) || input.maxDownloads < 1 || input.maxDownloads > 1_000_000)) throw new DomainError('VALIDATION', 'Download limit must be a whole number from 1 up.', { field: 'maxDownloads' })
  const disposition = input.disposition ?? 'attachment'
  if (disposition !== 'attachment' && disposition !== 'inline') throw new DomainError('VALIDATION', 'Disposition is attachment or inline.', { field: 'disposition' })
  const ipAllow = validateIpAllow(input.ipAllow)
  const label = input.label?.trim().slice(0, 80) || null
  if (ctx.principal.kind === 'user') {
    const u = await withDb((tx) => tx.one<{ email_verified_at: Date | null }>(`SELECT email_verified_at FROM users WHERE id = $1`, [(ctx.principal as { userId: string }).userId]), { readOnly: true })
    if (!u?.email_verified_at) throw new DomainError('EMAIL_NOT_VERIFIED', 'Verify your email address to create signed links.')
  }
  return withDb(async (tx) => {
    const o = await loadObject(tx, ctx, objectId, { forUpdate: true })
    if (o.state !== 'available') throw new DomainError('OBJECT_NOT_AVAILABLE', `This object is ${o.state}; links can only point at available objects.`, { state: o.state })
    await authorize(tx, ctx, 'share', o.bucketId, toRef({ id: o.id, key: o.key, owner_type: o.ownerType, owner_id: o.ownerId, access_mode: o.accessMode }))
    // A link can never outlive its object.
    let expires = Date.now() + input.ttlSeconds * 1000
    if (o.expiresAt) expires = Math.min(expires, o.expiresAt.getTime())
    if (expires - Date.now() < MIN_TTL_SECONDS * 1000) throw new DomainError('VALIDATION', 'This object expires too soon to share.', { field: 'ttlSeconds' })
    const exp = Math.floor(expires / 1000)
    const key = await tx.one<{ kid: string; secret_enc: string }>(`SELECT kid, secret_enc FROM signing_keys WHERE workspace_id = $1 AND status = 'active' ORDER BY created_at DESC LIMIT 1`, [ctx.workspaceId])
    if (!key) throw new DomainError('INTERNAL', 'No signing key.')
    const id = newId('lnk')
    await tx.query(
      `INSERT INTO signed_links (id, workspace_id, object_id, kid, label, expires_at, max_downloads, ip_allow, disposition, created_by_type, created_by)
       VALUES ($1,$2,$3,$4,$5,to_timestamp($6),$7,$8,$9,$10,$11)`,
      [id, ctx.workspaceId, objectId, key.kid, label, exp, input.maxDownloads ?? null, ipAllow, disposition, principalType(ctx.principal), principalId(ctx.principal)])
    await auditCtx(tx, ctx, { action: 'link.created', targetType: 'link', targetId: id, detail: { objectId, key: o.key, ttlSeconds: input.ttlSeconds, maxDownloads: input.maxDownloads ?? null, expiresAt: new Date(exp * 1000).toISOString() } })
    const token = makeToken(decrypt(key.secret_enc), id, key.kid, exp)
    return { id, token, path: `/s/${token}`, expiresAt: new Date(exp * 1000), maxDownloads: input.maxDownloads ?? null }
  })
}

export async function listLinks(ctx: Ctx, opts: { objectId?: string; status?: 'active' | 'all'; limit?: number } = {}): Promise<LinkRow[]> {
  need(ctx, 'link.read')
  const p: unknown[] = [ctx.workspaceId]
  let where = 'l.workspace_id = $1'
  if (opts.objectId) { p.push(opts.objectId); where += ` AND l.object_id = $${p.length}` }
  p.push(Math.min(opts.limit ?? 200, 500))
  const rows = await withDb((tx) => tx.rows<any>(`${LINK_SELECT} WHERE ${where} ORDER BY l.created_at DESC LIMIT $${p.length}`, p), { readOnly: true })
  const links = rows.map(mapLink)
  return opts.status === 'active' ? links.filter((l) => l.status === 'active') : links
}

/** Rebuilds the shareable path of an existing link from its signing key. Only its maker or an admin may see it. */
export async function getLinkPath(ctx: Ctx, id: string): Promise<string> {
  need(ctx, 'link.read')
  const r = await withDb((tx) => tx.one<any>(`SELECT l.*, k.secret_enc FROM signed_links l JOIN signing_keys k ON k.kid = l.kid WHERE l.id = $1 AND l.workspace_id = $2`, [id, ctx.workspaceId]), { readOnly: true })
  if (!r) throw new DomainError('NOT_FOUND', 'Link not found.')
  const mine = r.created_by_type === principalType(ctx.principal) && r.created_by === principalId(ctx.principal)
  const any = ctx.principal.kind === 'user' ? roleCan(ctx.principal.role, 'link.revoke_any') : ctx.principal.permission === 'admin'
  if (!mine && !any) throw new DomainError('FORBIDDEN', 'Only the person who made a link, or an admin, can copy it.')
  return `/s/${makeToken(decrypt(r.secret_enc), r.id, r.kid, Math.floor(new Date(r.expires_at).getTime() / 1000))}`
}

export async function revokeLink(ctx: Ctx, id: string) {
  need(ctx, 'link.read')
  await withDb(async (tx) => {
    const l = await tx.one<any>(`SELECT * FROM signed_links WHERE id = $1 AND workspace_id = $2 FOR UPDATE`, [id, ctx.workspaceId])
    if (!l) throw new DomainError('NOT_FOUND', 'Link not found.')
    const mine = l.created_by_type === principalType(ctx.principal) && l.created_by === principalId(ctx.principal)
    const any = ctx.principal.kind === 'user' ? roleCan(ctx.principal.role, 'link.revoke_any') : ctx.principal.permission === 'admin'
    if (!mine && !any) throw new DomainError('FORBIDDEN', 'Only the person who made a link, or an admin, can revoke it.')
    if (l.revoked_at) return
    await tx.query(`UPDATE signed_links SET revoked_at = now() WHERE id = $1`, [id])
    await auditCtx(tx, ctx, { action: 'link.revoked', targetType: 'link', targetId: id })
  })
}

// ------------------------------------------------------------------ redeem

export interface AccessMeta { ip?: string; userAgent?: string; range?: string | null }

type Result = 'ok' | 'expired' | 'revoked' | 'bad_sig' | 'policy_denied' | 'limit_reached' | 'ip_denied' | 'unavailable'

async function logAccess(workspaceId: string, linkId: string | null, objectId: string | null, result: Result, meta: AccessMeta, bytes = 0) {
  await withDb(async (tx) => {
    await tx.query(`INSERT INTO access_events (id, workspace_id, link_id, object_id, ip, user_agent, result, bytes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [newId('acc'), workspaceId, linkId, objectId, meta.ip ?? null, meta.userAgent?.slice(0, 200) ?? null, result, bytes])
    await append(tx, { workspaceId, actorType: 'link', actorId: linkId, action: 'link.accessed', targetType: 'object', targetId: objectId ?? undefined, ip: meta.ip, detail: { result } })
    await enqueue(tx, { topic: 'event', payload: { name: 'signedurl.accessed', workspaceId, data: { link_id: linkId, object_id: objectId, result, ip: meta.ip ?? null } } }, workspaceId)
  })
}

interface Loaded { link: any; object: ObjectRow; workspace: { id: string; status: string; plan: PlanKey; limits_override: any } }

async function loadByToken(token: string, meta: AccessMeta): Promise<Loaded> {
  const p = parseToken(token)
  if (!p) throw new DomainError('INVALID_SIGNATURE', 'This link is not valid.')
  const row = await withDb((tx) => tx.one<any>(
    `SELECT l.*, o.id AS o_id, w.status AS ws_status, w.plan AS ws_plan, w.limits_override AS ws_limits, k.secret_enc, k.status AS key_status
       FROM signed_links l JOIN objects o ON o.id = l.object_id JOIN workspaces w ON w.id = l.workspace_id JOIN signing_keys k ON k.kid = l.kid
      WHERE l.id = $1`, [p.linkId]), { readOnly: true })
  if (!row || row.kid !== p.kid) throw new DomainError('INVALID_SIGNATURE', 'This link is not valid.')
  if (row.key_status === 'retired' || !sigOk(decrypt(row.secret_enc), p) || Math.floor(new Date(row.expires_at).getTime() / 1000) !== p.exp) {
    await logAccess(row.workspace_id, row.id, row.object_id, 'bad_sig', meta).catch(() => {})
    throw new DomainError('INVALID_SIGNATURE', 'This link is not valid.')
  }
  const o = await withDb((tx) => tx.one<any>(`${SELECT_OBJECT} WHERE o.id = $1`, [row.object_id]), { readOnly: true })
  return { link: row, object: mapObject(o), workspace: { id: row.workspace_id, status: row.ws_status, plan: row.ws_plan, limits_override: row.ws_limits } }
}

function assertRedeemable(l: Loaded, meta: AccessMeta): { code: ErrorCode; result: Result; message: string } | null {
  const { link, object, workspace } = l
  if (workspace.status !== 'active') return { code: 'LINK_REVOKED', result: 'unavailable', message: 'This link is no longer available.' }
  if (link.revoked_at) return { code: 'LINK_REVOKED', result: 'revoked', message: 'This link was revoked.' }
  if (object.state === 'soft_deleted' || object.state === 'purged') return { code: 'LINK_REVOKED', result: 'revoked', message: 'The file behind this link was deleted.' }
  const exp = Math.min(new Date(link.expires_at).getTime(), object.expiresAt ? object.expiresAt.getTime() : Infinity)
  if (exp <= Date.now()) return { code: 'LINK_EXPIRED', result: 'expired', message: 'This link has expired.' }
  if (object.state !== 'available') return { code: 'OBJECT_NOT_AVAILABLE', result: 'unavailable', message: 'The file is not available.' }
  if (link.max_downloads != null && link.download_count >= link.max_downloads) return { code: 'LINK_EXPIRED', result: 'limit_reached', message: 'This link reached its download limit.' }
  if (link.ip_allow?.length && (!meta.ip || !link.ip_allow.some((r: string) => ipMatches(meta.ip!, r)))) return { code: 'FORBIDDEN', result: 'ip_denied', message: 'This link cannot be opened from your network.' }
  return null
}

export interface LinkPeek { state: 'ok' | 'expired' | 'revoked' | 'limit_reached' | 'unavailable' | 'ip_denied' | 'invalid'; message?: string; fileName?: string; sizeBytes?: number; contentType?: string; expiresAt?: Date; remaining?: number | null; disposition?: 'attachment' | 'inline' }

/** Read-only look at a link for the landing page. Does not count as a download and is not logged. */
export async function peekLink(token: string, meta: AccessMeta = {}): Promise<LinkPeek> {
  let l: Loaded
  try { l = await loadByToken(token, meta) } catch { return { state: 'invalid', message: 'This link is not valid.' } }
  const bad = assertRedeemable(l, meta)
  if (bad) return { state: bad.result === 'bad_sig' || bad.result === 'policy_denied' ? 'invalid' : bad.result, message: bad.message }
  return {
    state: 'ok', fileName: l.object.key.slice(l.object.key.lastIndexOf('/') + 1), sizeBytes: l.object.sizeBytes, contentType: l.object.contentType, expiresAt: new Date(Math.min(new Date(l.link.expires_at).getTime(), l.object.expiresAt?.getTime() ?? Infinity)),
    remaining: l.link.max_downloads == null ? null : l.link.max_downloads - l.link.download_count, disposition: l.link.disposition,
  }
}

export interface Redeemed extends OpenedObject { disposition: 'attachment' | 'inline'; linkId: string; fileName: string }

/** Redeems a link: verifies the signature, checks every rule, counts the download atomically and opens the bytes. */
export async function redeemLink(token: string, meta: AccessMeta = {}): Promise<Redeemed> {
  const l = await loadByToken(token, meta)
  const bad = assertRedeemable(l, meta)
  if (bad) {
    await logAccess(l.workspace.id, l.link.id, l.object.id, bad.result, meta).catch(() => {})
    throw new DomainError(bad.code, bad.message, { reason: bad.result })
  }
  try { await assertEgressAvailable(l.workspace.id, l.workspace.plan, l.workspace.limits_override) } catch (e) {
    await logAccess(l.workspace.id, l.link.id, l.object.id, 'unavailable', meta).catch(() => {})
    throw e
  }
  // Atomic: concurrent redemptions can never push download_count past max_downloads.
  const claimed = await withDb((tx) => tx.one(
    `UPDATE signed_links SET download_count = download_count + 1 WHERE id = $1 AND revoked_at IS NULL AND (max_downloads IS NULL OR download_count < max_downloads) RETURNING id`, [l.link.id]))
  if (!claimed) {
    await logAccess(l.workspace.id, l.link.id, l.object.id, 'limit_reached', meta).catch(() => {})
    throw new DomainError('LINK_EXPIRED', 'This link reached its download limit.', { reason: 'limit_reached' })
  }
  const opened = await streamObject(l.workspace.id, l.workspace.plan, l.workspace.limits_override, l.object, meta.range)
  await logAccess(l.workspace.id, l.link.id, l.object.id, 'ok', meta, opened.end - opened.start + 1).catch(() => {})
  return { ...opened, disposition: l.link.disposition, linkId: l.link.id, fileName: l.object.key.slice(l.object.key.lastIndexOf('/') + 1) }
}

export interface AccessEventRow { id: string; linkId: string | null; objectId: string | null; ip: string | null; userAgent: string | null; result: string; bytes: number; at: Date }

export async function listAccessEvents(ctx: Ctx, opts: { objectId?: string; linkId?: string; limit?: number } = {}): Promise<AccessEventRow[]> {
  need(ctx, 'link.read')
  const p: unknown[] = [ctx.workspaceId]
  let where = 'workspace_id = $1'
  if (opts.objectId) { p.push(opts.objectId); where += ` AND object_id = $${p.length}` }
  if (opts.linkId) { p.push(opts.linkId); where += ` AND link_id = $${p.length}` }
  p.push(opts.limit ?? 50)
  const rows = await withDb((tx) => tx.rows<any>(`SELECT * FROM access_events WHERE ${where} ORDER BY at DESC LIMIT $${p.length}`, p), { readOnly: true })
  return rows.map((r) => ({ id: r.id, linkId: r.link_id, objectId: r.object_id, ip: r.ip, userAgent: r.user_agent, result: r.result, bytes: Number(r.bytes), at: r.at }))
}
