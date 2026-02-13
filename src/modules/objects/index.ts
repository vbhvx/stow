import { tx as withDb, type Tx } from '@/lib/db'
import { DomainError } from '@/lib/errors'
import { objectStore } from '@/lib/storage'
import type { Ctx } from '../workspaces/rbac'
import { auditCtx, need } from '../workspaces/guard'
import { authorize, toRef } from '../policies'
import { getBucket, SOFT_DELETE_DAYS } from '../buckets'
import { enqueue } from '../outbox'
import { assertEgressAvailable, recordEgress, snapshotStorage, checkQuotaAlerts } from '../usage'
import { validateMetadata, validateTags } from './keys'

export type ObjectState = 'pending' | 'verifying' | 'available' | 'rejected' | 'missing' | 'soft_deleted' | 'purged'

export interface ObjectRow {
  id: string; bucketId: string; bucketSlug: string; key: string; state: ObjectState; sizeBytes: number; contentType: string; sha256: string | null
  ownerType: 'user' | 'api_key'; ownerId: string; accessMode: 'workspace' | 'owner'; metadata: Record<string, string>; tags: string[]
  expiresAt: Date | null; expiryReason: string | null; rejectReason: string | null; cold: boolean; lastAccessedAt: Date | null; createdAt: Date
  availableAt: Date | null; deletedAt: Date | null; purgeAfter: Date | null; version: number; storageKey: string
}

export const mapObject = (r: any): ObjectRow => ({
  id: r.id, bucketId: r.bucket_id, bucketSlug: r.bucket_slug, key: r.key, state: r.state, sizeBytes: Number(r.size_bytes), contentType: r.content_type, sha256: r.sha256,
  ownerType: r.owner_type, ownerId: r.owner_id, accessMode: r.access_mode, metadata: r.metadata, tags: r.tags, expiresAt: r.expires_at, expiryReason: r.expiry_reason,
  rejectReason: r.reject_reason, cold: r.cold, lastAccessedAt: r.last_accessed_at, createdAt: r.created_at, availableAt: r.available_at, deletedAt: r.deleted_at,
  purgeAfter: r.purge_after, version: r.version, storageKey: r.storage_key,
})

export const SELECT_OBJECT = `SELECT o.*, b.slug AS bucket_slug FROM objects o JOIN buckets b ON b.id = o.bucket_id`

/** Loads an object in the caller's workspace, or 404. Never leaks existence across workspaces or key scopes. */
export async function loadObject(tx: Tx, ctx: Ctx, id: string, opts: { forUpdate?: boolean; includeDeleted?: boolean } = {}) {
  const r = await tx.one<any>(`${SELECT_OBJECT} WHERE o.id = $1 AND o.workspace_id = $2 ${opts.includeDeleted ? '' : `AND o.state <> 'purged'`} ${opts.forUpdate ? 'FOR UPDATE OF o' : ''}`, [id, ctx.workspaceId])
  if (!r) throw new DomainError('NOT_FOUND', 'Object not found.')
  if (ctx.principal.kind === 'key' && ctx.principal.bucketIds && !ctx.principal.bucketIds.includes(r.bucket_id)) throw new DomainError('NOT_FOUND', 'Object not found.')
  return mapObject(r)
}

const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)

export interface ListOptions { prefix?: string; delimiter?: string | null; cursor?: string; limit?: number; q?: string; tag?: string; state?: ObjectState; minSize?: number; createdAfter?: string; metadata?: Record<string, string> }
export interface FolderRow { name: string; prefix: string; objectCount: number; totalBytes: number }

const encodeCursor = (key: string) => Buffer.from(JSON.stringify({ k: key })).toString('base64url')
const decodeCursor = (c?: string) => { if (!c) return null; try { return String(JSON.parse(Buffer.from(c, 'base64url').toString()).k) } catch { throw new DomainError('VALIDATION', 'Invalid cursor.', { field: 'cursor' }) } }

/** Folder-like listing: keys under `prefix`, grouped at `delimiter` like S3 CommonPrefixes. Keyset-paginated, never OFFSET. */
export async function listObjects(ctx: Ctx, bucketIdOrSlug: string, o: ListOptions = {}): Promise<{ folders: FolderRow[]; objects: ObjectRow[]; nextCursor: string | null }> {
  need(ctx, 'object.read')
  const bucket = await getBucket(ctx, bucketIdOrSlug)
  const prefix = o.prefix ?? ''
  const limit = Math.min(Math.max(o.limit ?? 100, 1), 1000)
  const states = o.state ? [o.state] : ['pending', 'verifying', 'available', 'missing', 'rejected']
  const searching = !!(o.q || o.tag || o.metadata || o.minSize || o.createdAfter)
  const delimiter = searching ? null : o.delimiter === undefined ? '/' : o.delimiter
  const cursor = decodeCursor(o.cursor)

  const p: unknown[] = [ctx.workspaceId, bucket.id, states, `${likeEscape(prefix)}%`]
  const where = [`o.workspace_id = $1`, `o.bucket_id = $2`, `o.state = ANY($3)`, `o.key LIKE $4`]
  if (o.q) { p.push(`%${likeEscape(o.q)}%`); where.push(`(o.key ILIKE $${p.length} OR o.metadata::text ILIKE $${p.length})`) }
  if (o.tag) { p.push(o.tag); where.push(`$${p.length} = ANY(o.tags)`) }
  if (o.minSize) { p.push(o.minSize); where.push(`o.size_bytes >= $${p.length}`) }
  if (o.createdAfter) { p.push(o.createdAfter); where.push(`o.created_at >= $${p.length}::timestamptz`) }
  if (o.metadata) for (const [k, v] of Object.entries(o.metadata)) { p.push(JSON.stringify({ [k.toLowerCase()]: v })); where.push(`o.metadata @> $${p.length}::jsonb`) }

  return withDb(async (tx) => {
    let folders: FolderRow[] = []
    const objWhere = [...where]
    const objParams = [...p]
    if (delimiter === '/') {
      const plen = prefix.length
      objWhere.push(`position('/' in substr(o.key, ${plen + 1})) = 0`)
      if (!cursor) {
        const rows = await tx.rows<any>(
          `SELECT split_part(substr(o.key, ${plen + 1}), '/', 1) AS name, count(*)::int AS n, COALESCE(sum(o.size_bytes),0) AS bytes FROM objects o
            WHERE ${where.join(' AND ')} AND position('/' in substr(o.key, ${plen + 1})) > 0 GROUP BY 1 ORDER BY 1 LIMIT 500`, p)
        folders = rows.map((r) => ({ name: r.name, prefix: `${prefix}${r.name}/`, objectCount: r.n, totalBytes: Number(r.bytes) }))
      }
    }
    if (cursor) { objParams.push(cursor); objWhere.push(`o.key > $${objParams.length}`) }
    objParams.push(limit + 1)
    const rows = await tx.rows<any>(`${SELECT_OBJECT} WHERE ${objWhere.join(' AND ')} ORDER BY o.key, o.id LIMIT $${objParams.length}`, objParams)
    const page = rows.slice(0, limit).map(mapObject)
    return { folders, objects: page, nextCursor: rows.length > limit ? encodeCursor(page[page.length - 1]!.key) : null }
  }, { readOnly: true })
}

export async function getObject(ctx: Ctx, id: string): Promise<ObjectRow> {
  need(ctx, 'object.read')
  return withDb(async (tx) => {
    const o = await loadObject(tx, ctx, id, { includeDeleted: true })
    await authorize(tx, ctx, 'read', o.bucketId, toRef({ id: o.id, key: o.key, owner_type: o.ownerType, owner_id: o.ownerId, access_mode: o.accessMode }))
    return o
  }, { readOnly: true })
}

export async function findByKey(ctx: Ctx, bucketIdOrSlug: string, key: string): Promise<ObjectRow | null> {
  const bucket = await getBucket(ctx, bucketIdOrSlug)
  const r = await withDb((tx) => tx.one<any>(`${SELECT_OBJECT} WHERE o.workspace_id = $1 AND o.bucket_id = $2 AND o.key = $3 AND o.state IN ('pending','verifying','available','missing')`, [ctx.workspaceId, bucket.id, key]), { readOnly: true })
  return r ? mapObject(r) : null
}

const refOf = (o: ObjectRow) => toRef({ id: o.id, key: o.key, owner_type: o.ownerType, owner_id: o.ownerId, access_mode: o.accessMode })

export async function updateObject(ctx: Ctx, id: string, patch: { metadata?: unknown; tags?: unknown; expiresAt?: string | null }, opts: { ifVersion?: number } = {}) {
  need(ctx, 'object.write')
  const metadata = patch.metadata !== undefined ? validateMetadata(patch.metadata) : undefined
  const tags = patch.tags !== undefined ? validateTags(patch.tags) : undefined
  let expiresAt: Date | null | undefined
  if (patch.expiresAt !== undefined) {
    expiresAt = patch.expiresAt === null || patch.expiresAt === '' ? null : new Date(patch.expiresAt)
    if (expiresAt && (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now())) throw new DomainError('VALIDATION', 'Expiry must be a date in the future.', { field: 'expiresAt' })
  }
  return withDb(async (tx) => {
    const o = await loadObject(tx, ctx, id, { forUpdate: true })
    if (o.state === 'soft_deleted') throw new DomainError('INVALID_TRANSITION', 'Restore the object before editing it.')
    await authorize(tx, ctx, 'write', o.bucketId, refOf(o))
    if (opts.ifVersion !== undefined && opts.ifVersion !== o.version) throw new DomainError('PRECONDITION_FAILED', 'The object changed since you loaded it. Reload and try again.', { version: o.version })
    await tx.query(
      `UPDATE objects SET metadata = COALESCE($3::jsonb, metadata), tags = COALESCE($4, tags), expires_at = CASE WHEN $5 THEN $6 ELSE expires_at END,
         expiry_reason = CASE WHEN $5 THEN CASE WHEN $6::timestamptz IS NULL THEN NULL ELSE 'object' END ELSE expiry_reason END, version = version + 1 WHERE id = $1 AND workspace_id = $2`,
      [id, ctx.workspaceId, metadata ? JSON.stringify(metadata) : null, tags ?? null, expiresAt !== undefined, expiresAt ?? null])
    await auditCtx(tx, ctx, { action: 'object.updated', targetType: 'object', targetId: id, detail: { key: o.key, metadata: metadata !== undefined, tags: tags !== undefined, expiresAt: expiresAt !== undefined } })
    return loadObject(tx, ctx, id)
  })
}

/** Soft delete. The object is unreadable and its links stop at once; bytes go after the grace window. */
export async function deleteObject(ctx: Ctx, id: string) {
  return withDb(async (tx) => {
    const o = await loadObject(tx, ctx, id, { forUpdate: true })
    if (o.state === 'soft_deleted') return o
    await authorize(tx, ctx, 'delete', o.bucketId, refOf(o))
    await softDeleteTx(tx, ctx.workspaceId, [o.id], 'user')
    await auditCtx(tx, ctx, { action: 'object.deleted', targetType: 'object', targetId: id, detail: { key: o.key, bucket: o.bucketSlug, sizeBytes: o.sizeBytes } })
    await enqueue(tx, { topic: 'event', payload: { name: 'object.deleted', workspaceId: ctx.workspaceId, data: { object_id: id, bucket_id: o.bucketId, key: o.key } } }, ctx.workspaceId)
    return loadObject(tx, ctx, id, { includeDeleted: true })
  })
}

/** Shared by user deletes, lifecycle expiry and bucket deletes. */
export async function softDeleteTx(tx: Tx, workspaceId: string, ids: string[], reason: 'user' | 'expired' | 'lifecycle') {
  if (!ids.length) return 0
  const r = await tx.query(
    `UPDATE objects SET state = 'soft_deleted', deleted_at = now(), purge_after = now() + ($3 || ' days')::interval, expiry_reason = COALESCE($4, expiry_reason), version = version + 1
      WHERE workspace_id = $1 AND id = ANY($2) AND state IN ('pending','verifying','available','missing','rejected')`,
    [workspaceId, ids, String(SOFT_DELETE_DAYS), reason === 'user' ? null : reason])
  await tx.query(`UPDATE signed_links SET revoked_at = COALESCE(revoked_at, now()) WHERE workspace_id = $1 AND object_id = ANY($2) AND revoked_at IS NULL`, [workspaceId, ids])
  await snapshotStorage(tx, workspaceId)
  return r.rowCount ?? 0
}

export async function restoreObject(ctx: Ctx, id: string) {
  return withDb(async (tx) => {
    const o = await loadObject(tx, ctx, id, { forUpdate: true, includeDeleted: true })
    if (o.state !== 'soft_deleted') throw new DomainError('INVALID_TRANSITION', 'Only deleted objects can be restored.')
    if (!o.purgeAfter || o.purgeAfter.getTime() <= Date.now()) throw new DomainError('INVALID_TRANSITION', 'The restore window has closed.')
    await authorize(tx, ctx, 'delete', o.bucketId, refOf(o))
    const taken = await tx.one(`SELECT 1 FROM objects WHERE bucket_id = $1 AND key = $2 AND state IN ('pending','verifying','available','missing') AND id <> $3`, [o.bucketId, o.key, id])
    if (taken) throw new DomainError('CONFLICT', 'Another object now uses this key.')
    const bucket = await tx.one(`SELECT 1 FROM buckets WHERE id = $1 AND deleted_at IS NULL`, [o.bucketId])
    if (!bucket) throw new DomainError('CONFLICT', 'The bucket was deleted.')
    await tx.query(`UPDATE objects SET state = 'available', deleted_at = NULL, purge_after = NULL, expires_at = NULL, expiry_reason = NULL, version = version + 1 WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId])
    await snapshotStorage(tx, ctx.workspaceId)
    await auditCtx(tx, ctx, { action: 'object.restored', targetType: 'object', targetId: id, detail: { key: o.key } })
    return loadObject(tx, ctx, id)
  })
}

export interface OpenedObject { object: ObjectRow; stream: ReadableStream<Uint8Array>; size: number; start: number; end: number; partial: boolean }

/** Authenticated download. Only `available` objects can be read; egress is metered. */
export async function openObject(ctx: Ctx, id: string, range?: string | null): Promise<OpenedObject> {
  need(ctx, 'object.read')
  const object = await withDb(async (tx) => {
    const o = await loadObject(tx, ctx, id, { includeDeleted: true })
    await authorize(tx, ctx, 'read', o.bucketId, refOf(o))
    return o
  }, { readOnly: true })
  if (object.state !== 'available') throw new DomainError('OBJECT_NOT_AVAILABLE', object.state === 'soft_deleted' ? 'This object was deleted.' : `This object is ${object.state}, so it cannot be read yet.`, { state: object.state })
  await assertEgressAvailable(ctx.workspaceId, ctx.plan, ctx.limitsOverride)
  return streamObject(ctx.workspaceId, ctx.plan, ctx.limitsOverride, object, range)
}

/** Shared by authenticated reads, signed links and public buckets. */
export async function streamObject(workspaceId: string, plan: Ctx['plan'], override: Ctx['limitsOverride'], object: ObjectRow, rangeHeader?: string | null): Promise<OpenedObject> {
  const size = object.sizeBytes
  let start = 0, end = Math.max(size - 1, 0), partial = false
  if (rangeHeader && size > 0) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim())
    if (!m || (m[1] === '' && m[2] === '')) throw new DomainError('VALIDATION', 'Unsupported Range header.')
    if (m[1] === '') { start = Math.max(size - Number(m[2]), 0) } else { start = Number(m[1]); if (m[2] !== '') end = Math.min(Number(m[2]), size - 1) }
    if (start > end || start >= size) throw new DomainError('VALIDATION', 'Range not satisfiable.', { size })
    partial = true
  }
  const stream = size === 0 ? new ReadableStream<Uint8Array>({ start(c) { c.close() } }) : await objectStore().get(object.storageKey, partial ? { start, end } : undefined)
  const bytes = size === 0 ? 0 : end - start + 1
  await recordEgress(workspaceId, bytes)
  await withDb((tx) => tx.query(`UPDATE objects SET last_accessed_at = now() WHERE id = $1 AND workspace_id = $2`, [object.id, workspaceId]))
  void checkQuotaAlerts(workspaceId, plan, override).catch(() => {})
  return { object, stream, size, start, end, partial }
}

export async function expiringSoon(ctx: Ctx, withinHours = 72, limit = 8): Promise<ObjectRow[]> {
  const rows = await withDb((tx) => tx.rows<any>(
    `${SELECT_OBJECT} WHERE o.workspace_id = $1 AND o.state = 'available' AND o.expires_at IS NOT NULL AND o.expires_at < now() + ($2 || ' hours')::interval ORDER BY o.expires_at LIMIT $3`, [ctx.workspaceId, String(withinHours), limit]), { readOnly: true })
  return rows.map(mapObject)
}

export async function searchObjects(ctx: Ctx, q: string, limit = 8): Promise<ObjectRow[]> {
  if (!q.trim()) return []
  const rows = await withDb((tx) => tx.rows<any>(
    `${SELECT_OBJECT} WHERE o.workspace_id = $1 AND b.deleted_at IS NULL AND o.state IN ('available','pending','verifying') AND (o.key ILIKE $2 OR o.metadata::text ILIKE $2) ORDER BY o.created_at DESC LIMIT $3`, [ctx.workspaceId, `%${likeEscape(q.trim())}%`, limit]), { readOnly: true })
  return rows.map(mapObject).filter((o) => ctx.principal.kind !== 'key' || !ctx.principal.bucketIds || ctx.principal.bucketIds.includes(o.bucketId))
}

