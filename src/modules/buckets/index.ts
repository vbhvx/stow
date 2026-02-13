import { newId } from '@/lib/ids'
import { tx as withDb, isUniqueViolation, type Tx } from '@/lib/db'
import { DomainError } from '@/lib/errors'
import { principalId, type Ctx } from '../workspaces/rbac'
import { auditCtx, need, requireActive } from '../workspaces/guard'
import { loadLimits } from '../workspaces'
import { enqueue } from '../outbox'
import { snapshotStorage } from '../usage'

export const SOFT_DELETE_DAYS = 7
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/

export interface BucketRow {
  id: string; slug: string; visibility: 'private' | 'public_read'; maxObjectBytes: number | null; allowedMime: string[]
  defaultTtlSeconds: number | null; createdAt: Date; objectCount: number; totalBytes: number
}

const map = (r: any): BucketRow => ({
  id: r.id, slug: r.slug, visibility: r.visibility, maxObjectBytes: r.max_object_bytes, allowedMime: r.allowed_mime, defaultTtlSeconds: r.default_ttl_seconds,
  createdAt: r.created_at, objectCount: r.object_count ?? 0, totalBytes: Number(r.total_bytes ?? 0),
})

const WITH_COUNTS = `SELECT b.*, (SELECT count(*)::int FROM objects o WHERE o.bucket_id = b.id AND o.state IN ('pending','verifying','available','missing')) AS object_count,
  (SELECT COALESCE(sum(size_bytes),0) FROM objects o WHERE o.bucket_id = b.id AND o.state = 'available') AS total_bytes FROM buckets b`

export interface BucketInput {
  slug?: string; visibility?: 'private' | 'public_read'; maxObjectBytes?: number | null; allowedMime?: string[]; defaultTtlSeconds?: number | null
}

function validate(i: BucketInput, create: boolean) {
  if (create || i.slug !== undefined) {
    if (!i.slug || !SLUG_RE.test(i.slug)) throw new DomainError('VALIDATION', 'Use 3 to 63 lowercase letters, numbers and hyphens, starting and ending with a letter or number.', { field: 'slug' })
  }
  if (i.visibility !== undefined && i.visibility !== 'private' && i.visibility !== 'public_read') throw new DomainError('VALIDATION', 'Visibility is private or public read.', { field: 'visibility' })
  if (i.maxObjectBytes != null && (!Number.isInteger(i.maxObjectBytes) || i.maxObjectBytes <= 0)) throw new DomainError('VALIDATION', 'Maximum object size must be a positive number of bytes.', { field: 'maxObjectBytes' })
  if (i.defaultTtlSeconds != null && (!Number.isInteger(i.defaultTtlSeconds) || i.defaultTtlSeconds < 60)) throw new DomainError('VALIDATION', 'Default expiry must be at least 60 seconds.', { field: 'defaultTtlSeconds' })
  if (i.allowedMime) {
    if (i.allowedMime.length > 30) throw new DomainError('VALIDATION', 'At most 30 allowed types.', { field: 'allowedMime' })
    for (const m of i.allowedMime) if (!/^[a-z0-9][a-z0-9.+-]*\/([a-z0-9][a-z0-9.+-]*|\*)$/i.test(m)) throw new DomainError('VALIDATION', `"${m}" is not a content type. Use image/png or image/*.`, { field: 'allowedMime' })
  }
}

/** Keys may only reach buckets in their scope; everything else is "not found", never "forbidden", so existence does not leak. */
const visibleTo = (ctx: Ctx, bucketId: string) => ctx.principal.kind !== 'key' || !ctx.principal.bucketIds || ctx.principal.bucketIds.includes(bucketId)

export async function listBuckets(ctx: Ctx): Promise<BucketRow[]> {
  need(ctx, 'bucket.read')
  const rows = await withDb((tx) => tx.rows<any>(`${WITH_COUNTS} WHERE b.workspace_id = $1 AND b.deleted_at IS NULL ORDER BY b.created_at`, [ctx.workspaceId]), { readOnly: true })
  return rows.map(map).filter((b) => visibleTo(ctx, b.id))
}

/** Looks up by id (`bkt_…`) or slug within the caller's workspace. */
export async function getBucket(ctx: Ctx, idOrSlug: string, tx?: Tx): Promise<BucketRow> {
  need(ctx, 'bucket.read')
  const run = async (t: Tx) => t.one<any>(`${WITH_COUNTS} WHERE b.workspace_id = $1 AND b.deleted_at IS NULL AND (b.id = $2 OR b.slug = $2)`, [ctx.workspaceId, idOrSlug])
  const r = tx ? await run(tx) : await withDb(run, { readOnly: true })
  if (!r || !visibleTo(ctx, r.id)) throw new DomainError('NOT_FOUND', 'Bucket not found.')
  return map(r)
}

export async function createBucket(ctx: Ctx, input: BucketInput) {
  need(ctx, 'bucket.manage')
  validate(input, true)
  const id = newId('bkt')
  try {
    await withDb(async (tx) => {
      const n = (await tx.one<{ n: number }>(`SELECT count(*)::int AS n FROM buckets WHERE workspace_id = $1 AND deleted_at IS NULL`, [ctx.workspaceId]))!.n
      const limit = loadLimits(ctx).buckets
      if (n >= limit) throw new DomainError('PLAN_LIMIT', `Your plan allows ${limit} buckets.`, { metric: 'buckets', limit, used: n })
      await tx.query(
        `INSERT INTO buckets (id, workspace_id, slug, visibility, max_object_bytes, allowed_mime, default_ttl_seconds, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, ctx.workspaceId, input.slug, input.visibility ?? 'private', input.maxObjectBytes ?? null, input.allowedMime ?? [], input.defaultTtlSeconds ?? null, ctx.principal.kind === 'user' ? ctx.principal.userId : null])
      await auditCtx(tx, ctx, { action: 'bucket.created', targetType: 'bucket', targetId: id, after: { slug: input.slug, visibility: input.visibility ?? 'private' } })
    })
  } catch (e) {
    if (isUniqueViolation(e)) throw new DomainError('CONFLICT', 'A bucket with that name already exists in this workspace.', { field: 'slug' })
    throw e
  }
  return getBucket(ctx, id)
}

export async function updateBucket(ctx: Ctx, idOrSlug: string, patch: BucketInput) {
  need(ctx, 'bucket.manage')
  validate(patch, false)
  const b = await getBucket(ctx, idOrSlug)
  try {
    await withDb(async (tx) => {
      await tx.query(
        `UPDATE buckets SET slug = COALESCE($3, slug), visibility = COALESCE($4, visibility), max_object_bytes = CASE WHEN $5 THEN $6 ELSE max_object_bytes END,
           allowed_mime = COALESCE($7, allowed_mime), default_ttl_seconds = CASE WHEN $8 THEN $9 ELSE default_ttl_seconds END WHERE id = $1 AND workspace_id = $2`,
        [b.id, ctx.workspaceId, patch.slug ?? null, patch.visibility ?? null, 'maxObjectBytes' in patch, patch.maxObjectBytes ?? null, patch.allowedMime ?? null, 'defaultTtlSeconds' in patch, patch.defaultTtlSeconds ?? null])
      await auditCtx(tx, ctx, { action: 'bucket.updated', targetType: 'bucket', targetId: b.id, before: { slug: b.slug, visibility: b.visibility }, after: patch as Record<string, unknown> })
    })
  } catch (e) {
    if (isUniqueViolation(e)) throw new DomainError('CONFLICT', 'A bucket with that name already exists in this workspace.', { field: 'slug' })
    throw e
  }
  return getBucket(ctx, b.id)
}

/**
 * Deleting a bucket that still holds objects needs force. Force soft-deletes every live object (purged after the grace window)
 * and hides the bucket immediately.
 */
export async function deleteBucket(ctx: Ctx, idOrSlug: string, opts: { force?: boolean } = {}) {
  need(ctx, 'bucket.manage')
  requireActive(ctx)
  const b = await getBucket(ctx, idOrSlug)
  return withDb(async (tx) => {
    const live = (await tx.one<{ n: number }>(`SELECT count(*)::int AS n FROM objects WHERE bucket_id = $1 AND workspace_id = $2 AND state IN ('pending','verifying','available','missing')`, [b.id, ctx.workspaceId]))!.n
    if (live > 0 && !opts.force) throw new DomainError('BUCKET_NOT_EMPTY', `This bucket holds ${live} object${live === 1 ? '' : 's'}. Delete them first or confirm the forced delete.`, { objects: live })
    if (live > 0) {
      const gone = await tx.rows<{ id: string }>(
        `UPDATE objects SET state = 'soft_deleted', deleted_at = now(), purge_after = now() + ($3 || ' days')::interval, version = version + 1
          WHERE bucket_id = $1 AND workspace_id = $2 AND state IN ('pending','verifying','available','missing') RETURNING id`, [b.id, ctx.workspaceId, String(SOFT_DELETE_DAYS)])
      for (const o of gone.slice(0, 200)) await enqueue(tx, { topic: 'event', payload: { name: 'object.deleted', workspaceId: ctx.workspaceId, data: { object_id: o.id, bucket_id: b.id, reason: 'bucket_deleted' } } }, ctx.workspaceId)
    }
    await tx.query(`UPDATE lifecycle_rules SET enabled = false WHERE bucket_id = $1`, [b.id])
    await tx.query(`UPDATE signed_links SET revoked_at = now() WHERE revoked_at IS NULL AND object_id IN (SELECT id FROM objects WHERE bucket_id = $1)`, [b.id])
    await tx.query(`UPDATE buckets SET deleted_at = now() WHERE id = $1 AND workspace_id = $2`, [b.id, ctx.workspaceId])
    await snapshotStorage(tx, ctx.workspaceId)
    await auditCtx(tx, ctx, { action: 'bucket.deleted', targetType: 'bucket', targetId: b.id, detail: { slug: b.slug, forced: !!opts.force, objects: live } })
    return { removedObjects: live }
  })
}

export { principalId }
