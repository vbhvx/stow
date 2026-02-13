import { tx as withDb } from '@/lib/db'
import { DomainError } from '@/lib/errors'
import { assertEgressAvailable } from '../usage'
import { mapObject, streamObject, type OpenedObject } from './index'

/** Anonymous read of an available object in a `public_read` bucket. Anything else answers 404 so private buckets do not leak. */
export async function openPublic(bucketId: string, key: string, range?: string | null): Promise<OpenedObject> {
  const r = await withDb((tx) => tx.one<any>(
    `SELECT o.*, b.slug AS bucket_slug, w.plan AS ws_plan, w.limits_override AS ws_limits
       FROM objects o JOIN buckets b ON b.id = o.bucket_id JOIN workspaces w ON w.id = o.workspace_id
      WHERE b.id = $1 AND b.visibility = 'public_read' AND b.deleted_at IS NULL AND w.status = 'active'
        AND o.key = $2 AND o.state = 'available' AND (o.expires_at IS NULL OR o.expires_at > now())`, [bucketId, key]), { readOnly: true })
  if (!r || r.access_mode === 'owner') throw new DomainError('NOT_FOUND', 'Not found.')
  await assertEgressAvailable(r.workspace_id, r.ws_plan, r.ws_limits)
  return streamObject(r.workspace_id, r.ws_plan, r.ws_limits, mapObject(r), range)
}
