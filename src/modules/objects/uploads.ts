import { newId } from '@/lib/ids'
import { tx as withDb, isUniqueViolation, type Tx } from '@/lib/db'
import { DomainError } from '@/lib/errors'
import { finalKey, objectStore, ObjectTooLargeError, stagingKey } from '@/lib/storage'
import { canonicalType, mimeAllowed, typeMatches } from '@/lib/storage/sniff'
import { append } from '../audit'
import { principalId, principalType, type Ctx } from '../workspaces/rbac'
import { auditCtx, need, requireActive } from '../workspaces/guard'
import { loadLimits } from '../workspaces'
import { authorize, draftRef } from '../policies'
import { getBucket } from '../buckets'
import { enqueue } from '../outbox'
import { assertCanStore, checkQuotaAlerts, recordUpload, snapshotStorage } from '../usage'
import { loadObject, type ObjectRow } from './index'
import { normalizeKey, validateContentType, validateMetadata, validateTags } from './keys'
import type { PlanKey } from '../plans'

export interface StartUploadInput {
  key: string; size: number; contentType: string; sha256?: string | null; metadata?: unknown; tags?: unknown; expiresAt?: string | null
}

export interface UploadTicket { uploadId: string; objectId: string; uploadUrl: string; expiresAt: Date; maxBytes: number }

const SESSION_TTL_MS = 60 * 60_000

export async function startUpload(ctx: Ctx, bucketIdOrSlug: string, input: StartUploadInput): Promise<UploadTicket> {
  need(ctx, 'object.write')
  const key = normalizeKey(input.key)
  const contentType = validateContentType(input.contentType)
  if (!Number.isInteger(input.size) || input.size < 0) throw new DomainError('VALIDATION', 'Size must be a whole number of bytes.', { field: 'size' })
  const sha = input.sha256 ? String(input.sha256).toLowerCase() : null
  if (sha && !/^[0-9a-f]{64}$/.test(sha)) throw new DomainError('VALIDATION', 'sha256 must be 64 hex characters.', { field: 'sha256' })
  const metadata = validateMetadata(input.metadata)
  const tags = validateTags(input.tags)
  let expiresAt: Date | null = null
  if (input.expiresAt) {
    expiresAt = new Date(input.expiresAt)
    if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) throw new DomainError('VALIDATION', 'Expiry must be a date in the future.', { field: 'expiresAt' })
  }
  const bucket = await getBucket(ctx, bucketIdOrSlug)
  const limits = loadLimits(ctx)
  const maxBytes = Math.min(bucket.maxObjectBytes ?? Number.POSITIVE_INFINITY, limits.maxObjectBytes)
  if (input.size > maxBytes) throw new DomainError('TOO_LARGE', `That file is ${input.size} bytes; this bucket accepts up to ${maxBytes}.`, { maxBytes, size: input.size })
  if (!mimeAllowed(bucket.allowedMime, contentType)) throw new DomainError('MIME_NOT_ALLOWED', `This bucket does not accept ${canonicalType(contentType)}.`, { allowed: bucket.allowedMime })

  const objectId = newId('obj')
  const uploadId = newId('upl')
  const session = new Date(Date.now() + SESSION_TTL_MS)
  try {
    await withDb(async (tx) => {
      await authorize(tx, ctx, 'write', bucket.id, draftRef(ctx, key))
      const live = await tx.one(`SELECT 1 FROM objects WHERE bucket_id = $1 AND key = $2 AND state IN ('pending','verifying','available','missing')`, [bucket.id, key])
      if (live) throw new DomainError('CONFLICT', `An object named ${key} already exists in this bucket.`, { field: 'key' })
      await assertCanStore(tx, ctx.workspaceId, limits, input.size)
      await tx.query(
        `INSERT INTO objects (id, workspace_id, bucket_id, key, state, content_type, storage_key, owner_type, owner_id, metadata, tags, expires_at, expiry_reason)
         VALUES ($1,$2,$3,$4,'pending',$5,$6,$7,$8,$9,$10,$11,$12)`,
        [objectId, ctx.workspaceId, bucket.id, key, canonicalType(contentType), finalKey(ctx.workspaceId, bucket.id, objectId), principalType(ctx.principal), principalId(ctx.principal), JSON.stringify(metadata), tags, expiresAt, expiresAt ? 'object' : null])
      await tx.query(
        `INSERT INTO upload_sessions (id, workspace_id, bucket_id, object_id, declared_size, declared_sha256, declared_type, principal_type, principal_id, expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [uploadId, ctx.workspaceId, bucket.id, objectId, input.size, sha, canonicalType(contentType), principalType(ctx.principal), principalId(ctx.principal), session])
    })
  } catch (e) {
    if (isUniqueViolation(e)) throw new DomainError('CONFLICT', `An object named ${key} already exists in this bucket.`, { field: 'key' })
    throw e
  }
  return { uploadId, objectId, uploadUrl: `/api/v1/uploads/${uploadId}/content`, expiresAt: session, maxBytes: Number.isFinite(maxBytes) ? maxBytes : limits.maxObjectBytes }
}

async function loadSession(tx: Tx, ctx: Ctx, uploadId: string, lock = false) {
  const s = await tx.one<any>(`SELECT * FROM upload_sessions WHERE id = $1 AND workspace_id = $2 ${lock ? 'FOR UPDATE' : ''}`, [uploadId, ctx.workspaceId])
  if (!s) throw new DomainError('NOT_FOUND', 'Upload not found.')
  if (s.principal_type !== principalType(ctx.principal) || s.principal_id !== principalId(ctx.principal)) throw new DomainError('NOT_FOUND', 'Upload not found.')
  return s
}

/** Receives the bytes into staging. Content-Length must match the declared size; the stream is capped at it. */
export async function receiveUpload(ctx: Ctx, uploadId: string, body: ReadableStream<Uint8Array> | Uint8Array, contentLength?: number | null) {
  need(ctx, 'object.write')
  const s = await withDb((tx) => loadSession(tx, ctx, uploadId), { readOnly: true })
  if (s.status !== 'pending') throw new DomainError('CONFLICT', `This upload is ${s.status}.`, { status: s.status })
  if (new Date(s.expires_at) <= new Date()) {
    await withDb((tx) => tx.query(`UPDATE upload_sessions SET status = 'expired' WHERE id = $1`, [uploadId]))
    throw new DomainError('CONFLICT', 'This upload session expired. Start again.')
  }
  const declared = Number(s.declared_size)
  if (contentLength != null && contentLength !== declared) throw new DomainError('SIZE_MISMATCH', `Content-Length is ${contentLength} but the upload declared ${declared} bytes.`, { declared, received: contentLength })
  const store = objectStore()
  let res
  try {
    res = await store.put(stagingKey(uploadId), body, { maxBytes: declared })
  } catch (e) {
    if (e instanceof ObjectTooLargeError) throw new DomainError('SIZE_MISMATCH', `The body is larger than the declared ${declared} bytes.`, { declared })
    throw e
  }
  if (res.size !== declared) {
    await store.delete(stagingKey(uploadId))
    throw new DomainError('SIZE_MISMATCH', `Received ${res.size} bytes but the upload declared ${declared}.`, { declared, received: res.size })
  }
  await withDb((tx) => tx.query(`UPDATE upload_sessions SET status = 'uploaded', received_bytes = $2, received_sha256 = $3 WHERE id = $1 AND status = 'pending'`, [uploadId, res.size, res.sha256]))
  return { receivedBytes: res.size, sha256: res.sha256 }
}

/** Moves the object to `verifying` and queues the verification job in the same transaction. */
export async function completeUpload(ctx: Ctx, uploadId: string): Promise<ObjectRow> {
  need(ctx, 'object.write')
  requireActive(ctx)
  return withDb(async (tx) => {
    const s = await loadSession(tx, ctx, uploadId, true)
    if (s.status === 'completed') throw new DomainError('CONFLICT', 'This upload was already completed.')
    if (s.status !== 'uploaded') throw new DomainError('CONFLICT', s.status === 'pending' ? 'Send the bytes before completing the upload.' : `This upload is ${s.status}.`, { status: s.status })
    await tx.query(`UPDATE upload_sessions SET status = 'completed' WHERE id = $1`, [uploadId])
    await tx.query(`UPDATE objects SET state = 'verifying', version = version + 1 WHERE id = $1 AND workspace_id = $2 AND state = 'pending'`, [s.object_id, ctx.workspaceId])
    await enqueue(tx, { topic: 'verify_upload', payload: { objectId: s.object_id } }, ctx.workspaceId)
    return loadObject(tx, ctx, s.object_id)
  })
}

export async function abortUpload(ctx: Ctx, uploadId: string) {
  need(ctx, 'object.write')
  await withDb(async (tx) => {
    const s = await loadSession(tx, ctx, uploadId, true)
    if (s.status === 'completed') throw new DomainError('CONFLICT', 'This upload was already completed.')
    if (s.status === 'aborted') return
    await tx.query(`UPDATE upload_sessions SET status = 'aborted' WHERE id = $1`, [uploadId])
    await tx.query(`UPDATE objects SET state = 'rejected', reject_reason = 'aborted', version = version + 1 WHERE id = $1 AND workspace_id = $2 AND state IN ('pending','verifying')`, [s.object_id, ctx.workspaceId])
    await auditCtx(tx, ctx, { action: 'upload.aborted', targetType: 'object', targetId: s.object_id })
  })
  await objectStore().delete(stagingKey(uploadId)).catch(() => {})
}

/** One call for small files: start, receive, complete and verify inline. */
export async function uploadDirect(ctx: Ctx, bucketIdOrSlug: string, input: Omit<StartUploadInput, 'size'> & { data: Uint8Array }): Promise<ObjectRow> {
  const t = await startUpload(ctx, bucketIdOrSlug, { ...input, size: input.data.length })
  try {
    await receiveUpload(ctx, t.uploadId, input.data, input.data.length)
    await completeUpload(ctx, t.uploadId)
  } catch (e) {
    await abortUpload(ctx, t.uploadId).catch(() => {})
    throw e
  }
  await verifyUpload(t.objectId)
  return withDb(async (tx) => {
    const o = await loadObject(tx, ctx, t.objectId, { includeDeleted: true })
    if (o.state === 'rejected') throw new DomainError(o.rejectReason === 'checksum_mismatch' ? 'CHECKSUM_MISMATCH' : 'MIME_NOT_ALLOWED', rejectMessage(o.rejectReason), { reason: o.rejectReason })
    return o
  })
}

export function rejectMessage(reason: string | null) {
  switch (reason) {
    case 'checksum_mismatch': return 'The SHA-256 of the uploaded bytes does not match the checksum you declared.'
    case 'type_mismatch': return 'The file contents do not match the declared content type.'
    case 'size_mismatch': return 'The stored size does not match the declared size.'
    case 'missing_bytes': return 'The uploaded bytes were not found.'
    default: return reason ?? 'The upload was rejected.'
  }
}

/** Job handler: size, SHA-256 and magic-byte checks, then atomic promotion from staging to the final key. */
export async function verifyUpload(objectId: string): Promise<void> {
  const data = await withDb((tx) => tx.one<any>(
    `SELECT o.*, u.id AS upload_id, u.declared_size, u.declared_sha256, u.declared_type, u.received_sha256, u.principal_type, u.principal_id, b.default_ttl_seconds, w.plan, w.limits_override
       FROM objects o JOIN upload_sessions u ON u.object_id = o.id JOIN buckets b ON b.id = o.bucket_id JOIN workspaces w ON w.id = o.workspace_id
      WHERE o.id = $1 AND o.state = 'verifying' ORDER BY u.created_at DESC LIMIT 1`, [objectId]), { readOnly: true })
  if (!data) return
  const store = objectStore()
  const staging = stagingKey(data.upload_id)
  const reject = async (reason: string) => {
    await store.delete(staging).catch(() => {})
    await withDb(async (tx) => {
      const r = await tx.query(`UPDATE objects SET state = 'rejected', reject_reason = $2, version = version + 1 WHERE id = $1 AND state = 'verifying'`, [objectId, reason])
      if (!r.rowCount) return
      await append(tx, { workspaceId: data.workspace_id, actorType: data.principal_type, actorId: data.principal_id, action: 'object.rejected', targetType: 'object', targetId: objectId, detail: { key: data.key, reason } })
      await enqueue(tx, { topic: 'event', payload: { name: 'object.rejected', workspaceId: data.workspace_id, data: { object_id: objectId, bucket_id: data.bucket_id, key: data.key, reason } } }, data.workspace_id)
    })
  }

  const head = await store.head(staging)
  if (!head) return reject('missing_bytes')
  if (head.size !== Number(data.declared_size)) return reject('size_mismatch')
  const sha = data.received_sha256 ?? (await store.checksum(staging))
  if (data.declared_sha256 && sha !== data.declared_sha256) return reject('checksum_mismatch')
  const m = typeMatches(data.declared_type, await store.readHead(staging, 64))
  if (!m.ok) return reject('type_mismatch')

  // Promote: the object becomes visible only once the bytes sit at their final key.
  await store.move(staging, data.storage_key)
  const expiresAt = data.expires_at ?? (data.default_ttl_seconds ? new Date(Date.now() + data.default_ttl_seconds * 1000) : null)
  const reason = data.expires_at ? 'object' : data.default_ttl_seconds ? 'bucket_default' : null
  await withDb(async (tx) => {
    const r = await tx.query(
      `UPDATE objects SET state = 'available', size_bytes = $2, sha256 = $3, available_at = now(), expires_at = $4, expiry_reason = $5, version = version + 1 WHERE id = $1 AND state = 'verifying'`,
      [objectId, head.size, sha, expiresAt, reason])
    if (!r.rowCount) return
    await recordUpload(tx, data.workspace_id)
    await snapshotStorage(tx, data.workspace_id)
    await append(tx, { workspaceId: data.workspace_id, actorType: data.principal_type, actorId: data.principal_id, action: 'object.created', targetType: 'object', targetId: objectId, detail: { key: data.key, sizeBytes: head.size, contentType: data.declared_type, sniffed: m.sniffed } })
    await enqueue(tx, { topic: 'event', payload: { name: 'object.created', workspaceId: data.workspace_id, data: { object_id: objectId, bucket_id: data.bucket_id, key: data.key, size_bytes: head.size, content_type: data.declared_type, sha256: sha } } }, data.workspace_id)
  })
  await checkQuotaAlerts(data.workspace_id, data.plan as PlanKey, data.limits_override ?? undefined).catch(() => {})
}
