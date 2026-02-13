import { randomBytes } from 'node:crypto'
import { newId } from '@/lib/ids'
import { tx as withDb } from '@/lib/db'
import { hashToken, safeEqual } from '@/lib/crypto'
import { DomainError } from '@/lib/errors'
import type { Ctx, KeyPermission } from '../workspaces/rbac'
import { auditCtx, need } from '../workspaces/guard'

export const KEY_PERMISSIONS: KeyPermission[] = ['read', 'write', 'admin']
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'
const rand = (n: number) => Array.from(randomBytes(n), (b) => ALPHABET[b % ALPHABET.length]).join('')

export interface KeyRow { id: string; name: string; prefix: string; permission: KeyPermission; bucketIds: string[] | null; createdAt: Date; lastUsedAt: Date | null; expiresAt: Date | null; revokedAt: Date | null; createdBy: string | null; status: 'active' | 'revoked' | 'expired' }

const map = (r: any): KeyRow => ({
  id: r.id, name: r.name, prefix: `stw_live_${r.prefix}`, permission: r.permission, bucketIds: r.bucket_ids, createdAt: r.created_at, lastUsedAt: r.last_used_at, expiresAt: r.expires_at, revokedAt: r.revoked_at, createdBy: r.created_by,
  status: r.revoked_at ? 'revoked' : r.expires_at && new Date(r.expires_at) <= new Date() ? 'expired' : 'active',
})

export async function listKeys(ctx: Ctx): Promise<KeyRow[]> {
  need(ctx, 'apikey.manage')
  const rows = await withDb((tx) => tx.rows<any>(`SELECT * FROM api_keys WHERE workspace_id = $1 ORDER BY created_at DESC`, [ctx.workspaceId]), { readOnly: true })
  return rows.map(map)
}

export interface CreateKeyInput { name: string; permission: KeyPermission; bucketIds?: string[] | null; expiresInDays?: number | null }

/** The full key is returned once; only a peppered SHA-256 of its secret half is stored. Needs a verified email. */
export async function createKey(ctx: Ctx, input: CreateKeyInput) {
  need(ctx, 'apikey.manage')
  if (ctx.principal.kind !== 'user') throw new DomainError('FORBIDDEN', 'API keys cannot create API keys.')
  const name = input.name.trim()
  if (!name || name.length > 60) throw new DomainError('VALIDATION', 'Name the key (up to 60 characters).', { field: 'name' })
  if (!KEY_PERMISSIONS.includes(input.permission)) throw new DomainError('VALIDATION', 'Permission is read, write or admin.', { field: 'permission' })
  if (input.expiresInDays != null && (!Number.isInteger(input.expiresInDays) || input.expiresInDays < 1 || input.expiresInDays > 730)) throw new DomainError('VALIDATION', 'Expiry is 1 to 730 days.', { field: 'expiresInDays' })
  const userId = ctx.principal.userId
  const u = await withDb((tx) => tx.one<{ email_verified_at: Date | null }>(`SELECT email_verified_at FROM users WHERE id = $1`, [userId]), { readOnly: true })
  if (!u?.email_verified_at) throw new DomainError('EMAIL_NOT_VERIFIED', 'Verify your email address to create API keys.')
  const id = newId('key')
  const prefix = rand(8)
  const secret = rand(32)
  const expires = input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 86_400_000) : null
  await withDb(async (tx) => {
    let bucketIds: string[] | null = null
    if (input.bucketIds?.length) {
      const found = await tx.rows<{ id: string }>(`SELECT id FROM buckets WHERE workspace_id = $1 AND deleted_at IS NULL AND id = ANY($2)`, [ctx.workspaceId, input.bucketIds])
      if (found.length !== new Set(input.bucketIds).size) throw new DomainError('VALIDATION', 'One of those buckets does not exist.', { field: 'bucketIds' })
      bucketIds = found.map((b) => b.id)
    }
    await tx.query(`INSERT INTO api_keys (id, workspace_id, name, prefix, key_hash, permission, bucket_ids, created_by, expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, ctx.workspaceId, name, prefix, hashToken(secret), input.permission, bucketIds, userId, expires])
    await auditCtx(tx, ctx, { action: 'apikey.created', targetType: 'api_key', targetId: id, after: { name, permission: input.permission, bucketIds, expires: expires?.toISOString() ?? null } })
  })
  return { id, key: `stw_live_${prefix}_${secret}`, prefix: `stw_live_${prefix}` }
}

export async function revokeKey(ctx: Ctx, id: string) {
  need(ctx, 'apikey.manage')
  await withDb(async (tx) => {
    const r = await tx.query(`UPDATE api_keys SET revoked_at = COALESCE(revoked_at, now()) WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId])
    if (!r.rowCount) throw new DomainError('NOT_FOUND', 'Key not found.')
    await auditCtx(tx, ctx, { action: 'apikey.revoked', targetType: 'api_key', targetId: id })
  })
}

const KEY_RE = /^stw_live_([a-z0-9]{8})_([a-z0-9]{32})$/

/** Resolves a Bearer token to a request context, or null. Revoked, expired and orphaned keys, and suspended workspaces, never authenticate. */
export async function authenticateKey(raw: string, meta: { ip?: string; requestId?: string } = {}): Promise<Ctx | null> {
  const m = KEY_RE.exec(raw.trim())
  if (!m) return null
  const r = await withDb((tx) => tx.one<any>(
    `SELECT k.*, w.slug, w.name AS ws_name, w.plan, w.status AS ws_status, w.limits_override, u.status AS creator_status
       FROM api_keys k JOIN workspaces w ON w.id = k.workspace_id LEFT JOIN users u ON u.id = k.created_by WHERE k.prefix = $1`, [m[1]]), { readOnly: true })
  if (!r || !safeEqual(r.key_hash, hashToken(m[2]!))) return null
  if (r.revoked_at || (r.expires_at && new Date(r.expires_at) <= new Date()) || r.ws_status === 'deleted') return null
  if (r.created_by && r.creator_status && r.creator_status !== 'active') return null
  if (!r.last_used_at || Date.now() - new Date(r.last_used_at).getTime() > 60_000) {
    await withDb((tx) => tx.query(`UPDATE api_keys SET last_used_at = now() WHERE id = $1`, [r.id])).catch(() => {})
  }
  return {
    workspaceId: r.workspace_id, slug: r.slug, name: r.ws_name, plan: r.plan, status: r.ws_status, limitsOverride: r.limits_override,
    principal: { kind: 'key', keyId: r.id, permission: r.permission, bucketIds: r.bucket_ids, createdBy: r.created_by }, ...meta,
  }
}
