import { newId } from '@/lib/ids'
import { tx as withDb, type Tx } from '@/lib/db'
import { DomainError } from '@/lib/errors'
import { objectStore } from '@/lib/storage'
import { append } from '../audit'
import { principalId, type Ctx } from '../workspaces/rbac'
import { auditCtx, need } from '../workspaces/guard'
import { getBucket } from '../buckets'
import { enqueue } from '../outbox'
import { softDeleteTx } from '../objects'
import { checkQuotaAlerts, snapshotStorage } from '../usage'
import type { PlanKey } from '../plans'

export interface RuleParams { bucketId: string; prefix: string; tag: string | null; minAgeSeconds: number; since: 'created' | 'last_access'; action: 'expire' | 'mark_cold' }
export interface RuleRow extends RuleParams { id: string; name: string; enabled: boolean; lastRunAt: Date | null; bucketSlug: string; createdAt: Date }
export interface RunRow { id: string; ruleId: string; startedAt: Date; finishedAt: Date | null; matched: number; matchedBytes: number; acted: number; status: string; dryRun: boolean; trigger: string }
export interface Preview { matched: number; matchedBytes: number; sample: { id: string; key: string; sizeBytes: number; ageSeconds: number }[] }

const BATCH = 1000

const mapRule = (r: any): RuleRow => ({
  id: r.id, name: r.name, bucketId: r.bucket_id, bucketSlug: r.bucket_slug, prefix: r.prefix, tag: r.tag, minAgeSeconds: r.min_age_seconds, since: r.since, action: r.action,
  enabled: r.enabled, lastRunAt: r.last_run_at, createdAt: r.created_at,
})

function validate(p: Partial<RuleParams> & { name?: string }, create: boolean) {
  if (create || p.name !== undefined) { if (!p.name?.trim() || p.name.length > 80) throw new DomainError('VALIDATION', 'Give the rule a name (up to 80 characters).', { field: 'name' }) }
  if (p.prefix !== undefined && (p.prefix.length > 512 || p.prefix.startsWith('/'))) throw new DomainError('VALIDATION', 'Prefix cannot start with a slash.', { field: 'prefix' })
  if (create || p.minAgeSeconds !== undefined) { if (!Number.isInteger(p.minAgeSeconds) || (p.minAgeSeconds as number) < 60) throw new DomainError('VALIDATION', 'Minimum age is at least one minute.', { field: 'minAgeSeconds' }) }
  if (p.since !== undefined && p.since !== 'created' && p.since !== 'last_access') throw new DomainError('VALIDATION', 'Age counts from creation or last access.', { field: 'since' })
  if (p.action !== undefined && p.action !== 'expire' && p.action !== 'mark_cold') throw new DomainError('VALIDATION', 'Action is expire or mark cold.', { field: 'action' })
  if (p.tag && !/^[a-z0-9][a-z0-9_-]{0,31}$/.test(p.tag)) throw new DomainError('VALIDATION', 'Tags are lowercase letters, numbers, dashes or underscores.', { field: 'tag' })
}

const like = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)

const matchSql = (since: RuleParams['since'], action: RuleParams['action']) => `
  o.workspace_id = $1 AND o.bucket_id = $2 AND o.state = 'available' AND o.key LIKE $3
  AND ($4::text IS NULL OR $4 = ANY(o.tags))
  AND ${since === 'last_access' ? 'COALESCE(o.last_accessed_at, o.available_at, o.created_at)' : 'COALESCE(o.available_at, o.created_at)'} <= now() - ($5 || ' seconds')::interval
  ${action === 'mark_cold' ? 'AND o.cold = false' : ''}`

const matchParams = (workspaceId: string, p: RuleParams) => [workspaceId, p.bucketId, `${like(p.prefix)}%`, p.tag, String(p.minAgeSeconds)]

export async function previewMatches(tx: Tx, workspaceId: string, p: RuleParams): Promise<Preview> {
  const params = matchParams(workspaceId, p)
  const sum = await tx.one<{ n: number; bytes: number }>(`SELECT count(*)::int AS n, COALESCE(sum(o.size_bytes),0)::bigint AS bytes FROM objects o WHERE ${matchSql(p.since, p.action)}`, params)
  const sample = await tx.rows<any>(`SELECT o.id, o.key, o.size_bytes, extract(epoch FROM now() - o.created_at)::int AS age FROM objects o WHERE ${matchSql(p.since, p.action)} ORDER BY o.created_at LIMIT 5`, params)
  return { matched: sum!.n, matchedBytes: Number(sum!.bytes), sample: sample.map((r) => ({ id: r.id, key: r.key, sizeBytes: Number(r.size_bytes), ageSeconds: r.age })) }
}

export async function listRules(ctx: Ctx): Promise<RuleRow[]> {
  need(ctx, 'lifecycle.read')
  const rows = await withDb((tx) => tx.rows<any>(`SELECT r.*, b.slug AS bucket_slug FROM lifecycle_rules r JOIN buckets b ON b.id = r.bucket_id WHERE r.workspace_id = $1 AND b.deleted_at IS NULL ORDER BY r.created_at DESC`, [ctx.workspaceId]), { readOnly: true })
  return rows.map(mapRule)
}

export async function getRule(ctx: Ctx, id: string): Promise<RuleRow> {
  need(ctx, 'lifecycle.read')
  const r = await withDb((tx) => tx.one<any>(`SELECT r.*, b.slug AS bucket_slug FROM lifecycle_rules r JOIN buckets b ON b.id = r.bucket_id WHERE r.id = $1 AND r.workspace_id = $2`, [id, ctx.workspaceId]), { readOnly: true })
  if (!r) throw new DomainError('NOT_FOUND', 'Rule not found.')
  return mapRule(r)
}

export interface RuleInput { name: string; bucket: string; prefix?: string; tag?: string | null; minAgeSeconds: number; since?: 'created' | 'last_access'; action?: 'expire' | 'mark_cold'; enabled?: boolean }

export async function createRule(ctx: Ctx, input: RuleInput) {
  need(ctx, 'lifecycle.manage')
  validate({ ...input, prefix: input.prefix ?? '' }, true)
  const bucket = await getBucket(ctx, input.bucket)
  const id = newId('rul')
  await withDb(async (tx) => {
    await tx.query(
      `INSERT INTO lifecycle_rules (id, workspace_id, bucket_id, name, prefix, tag, min_age_seconds, since, action, enabled, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [id, ctx.workspaceId, bucket.id, input.name.trim(), input.prefix ?? '', input.tag || null, input.minAgeSeconds, input.since ?? 'created', input.action ?? 'expire', input.enabled ?? false, principalId(ctx.principal)])
    await auditCtx(tx, ctx, { action: 'lifecycle.rule_created', targetType: 'lifecycle_rule', targetId: id, after: { ...input } })
  })
  return getRule(ctx, id)
}

export async function updateRule(ctx: Ctx, id: string, patch: Partial<Omit<RuleInput, 'bucket'>>) {
  need(ctx, 'lifecycle.manage')
  validate(patch, false)
  const cur = await getRule(ctx, id)
  await withDb(async (tx) => {
    await tx.query(
      `UPDATE lifecycle_rules SET name = $3, prefix = $4, tag = $5, min_age_seconds = $6, since = $7, action = $8, enabled = $9 WHERE id = $1 AND workspace_id = $2`,
      [id, ctx.workspaceId, patch.name?.trim() ?? cur.name, patch.prefix ?? cur.prefix, patch.tag === undefined ? cur.tag : patch.tag || null, patch.minAgeSeconds ?? cur.minAgeSeconds, patch.since ?? cur.since, patch.action ?? cur.action, patch.enabled ?? cur.enabled])
    await auditCtx(tx, ctx, { action: patch.enabled !== undefined && Object.keys(patch).length === 1 ? (patch.enabled ? 'lifecycle.rule_enabled' : 'lifecycle.rule_disabled') : 'lifecycle.rule_updated', targetType: 'lifecycle_rule', targetId: id, before: { name: cur.name, enabled: cur.enabled }, after: patch as Record<string, unknown> })
  })
  return getRule(ctx, id)
}

export async function deleteRule(ctx: Ctx, id: string) {
  need(ctx, 'lifecycle.manage')
  await withDb(async (tx) => {
    const r = await tx.query(`DELETE FROM lifecycle_rules WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId])
    if (!r.rowCount) throw new DomainError('NOT_FOUND', 'Rule not found.')
    await auditCtx(tx, ctx, { action: 'lifecycle.rule_deleted', targetType: 'lifecycle_rule', targetId: id })
  })
}

/** Dry run: what would be affected right now. Recorded in run history, changes nothing. Accepts a saved rule or draft parameters. */
export async function dryRun(ctx: Ctx, target: { ruleId: string } | { draft: Omit<RuleInput, 'name' | 'enabled'> }): Promise<Preview> {
  need(ctx, 'lifecycle.read')
  let params: RuleParams
  let ruleId: string | null = null
  if ('ruleId' in target) {
    const r = await getRule(ctx, target.ruleId)
    ruleId = r.id
    params = { bucketId: r.bucketId, prefix: r.prefix, tag: r.tag, minAgeSeconds: r.minAgeSeconds, since: r.since, action: r.action }
  } else {
    validate({ ...target.draft, name: 'draft' }, true)
    const b = await getBucket(ctx, target.draft.bucket)
    params = { bucketId: b.id, prefix: target.draft.prefix ?? '', tag: target.draft.tag || null, minAgeSeconds: target.draft.minAgeSeconds, since: target.draft.since ?? 'created', action: target.draft.action ?? 'expire' }
  }
  return withDb(async (tx) => {
    const p = await previewMatches(tx, ctx.workspaceId, params)
    if (ruleId) await tx.query(`INSERT INTO lifecycle_runs (id, workspace_id, rule_id, finished_at, matched, matched_bytes, status, dry_run, trigger) VALUES ($1,$2,$3,now(),$4,$5,'done',true,'dry_run')`, [newId('run'), ctx.workspaceId, ruleId, p.matched, p.matchedBytes])
    return p
  })
}

export async function listRuns(ctx: Ctx, ruleId?: string, limit = 30): Promise<(RunRow & { ruleName: string })[]> {
  need(ctx, 'lifecycle.read')
  const p: unknown[] = [ctx.workspaceId, limit]
  if (ruleId) p.push(ruleId)
  const rows = await withDb((tx) => tx.rows<any>(
    `SELECT r.*, l.name AS rule_name FROM lifecycle_runs r JOIN lifecycle_rules l ON l.id = r.rule_id WHERE r.workspace_id = $1 ${ruleId ? 'AND r.rule_id = $3' : ''} ORDER BY r.started_at DESC LIMIT $2`, p), { readOnly: true })
  return rows.map((r) => ({ id: r.id, ruleId: r.rule_id, ruleName: r.rule_name, startedAt: r.started_at, finishedAt: r.finished_at, matched: r.matched, matchedBytes: Number(r.matched_bytes), acted: r.acted, status: r.status, dryRun: r.dry_run, trigger: r.trigger }))
}

/** Executes one rule against its workspace. Locks the rule row so two workers never run it twice at once. */
export async function executeRule(ruleId: string, trigger: 'schedule' | 'manual', actor?: { type: 'user' | 'api_key'; id: string }): Promise<{ matched: number; acted: number } | null> {
  const meta = await withDb((tx) => tx.one<any>(`SELECT r.*, w.plan, w.limits_override FROM lifecycle_rules r JOIN workspaces w ON w.id = r.workspace_id WHERE r.id = $1 AND w.status = 'active'`, [ruleId]), { readOnly: true })
  if (!meta) return null
  const params: RuleParams = { bucketId: meta.bucket_id, prefix: meta.prefix, tag: meta.tag, minAgeSeconds: meta.min_age_seconds, since: meta.since, action: meta.action }
  const runId = newId('run')
  const out = await withDb(async (tx) => {
    const locked = await tx.one(`SELECT 1 FROM lifecycle_rules WHERE id = $1 FOR UPDATE SKIP LOCKED`, [ruleId])
    if (!locked) return null
    await tx.query(`INSERT INTO lifecycle_runs (id, workspace_id, rule_id, trigger) VALUES ($1,$2,$3,$4)`, [runId, meta.workspace_id, ruleId, trigger])
    const pre = await previewMatches(tx, meta.workspace_id, params)
    let acted = 0
    for (;;) {
      const ids = (await tx.rows<{ id: string }>(`SELECT o.id FROM objects o WHERE ${matchSql(params.since, params.action)} ORDER BY o.created_at LIMIT ${BATCH} FOR UPDATE SKIP LOCKED`, matchParams(meta.workspace_id, params))).map((r) => r.id)
      if (!ids.length) break
      if (params.action === 'expire') {
        acted += await softDeleteTx(tx, meta.workspace_id, ids, 'lifecycle')
        for (const id of ids.slice(0, 500)) await enqueue(tx, { topic: 'event', payload: { name: 'object.expired', workspaceId: meta.workspace_id, data: { object_id: id, bucket_id: meta.bucket_id, rule_id: ruleId, reason: 'lifecycle' } } }, meta.workspace_id)
      } else {
        const r = await tx.query(`UPDATE objects SET cold = true, version = version + 1 WHERE workspace_id = $1 AND id = ANY($2)`, [meta.workspace_id, ids])
        acted += r.rowCount ?? 0
      }
      if (ids.length < BATCH) break
    }
    await tx.query(`UPDATE lifecycle_runs SET finished_at = now(), matched = $2, matched_bytes = $3, acted = $4, status = 'done' WHERE id = $1`, [runId, pre.matched, pre.matchedBytes, acted])
    await tx.query(`UPDATE lifecycle_rules SET last_run_at = now() WHERE id = $1`, [ruleId])
    await append(tx, { workspaceId: meta.workspace_id, actorType: actor?.type ?? 'system', actorId: actor?.id ?? null, action: 'lifecycle.run', targetType: 'lifecycle_rule', targetId: ruleId, detail: { name: meta.name, matched: pre.matched, acted, action: params.action, trigger } })
    if (acted > 0 && params.action === 'expire') await enqueue(tx, { topic: 'notify', payload: { workspaceId: meta.workspace_id, audience: 'admins', kind: 'expired', title: `${acted} object${acted === 1 ? '' : 's'} expired`, body: `Rule "${meta.name}" moved ${acted} object${acted === 1 ? '' : 's'} to the 7-day deleted state.` } }, meta.workspace_id)
    if (acted > 0) await snapshotStorage(tx, meta.workspace_id)
    return { matched: pre.matched, acted }
  })
  if (out) await checkQuotaAlerts(meta.workspace_id, meta.plan as PlanKey, meta.limits_override).catch(() => {})
  return out
}

export async function runRuleNow(ctx: Ctx, id: string) {
  need(ctx, 'lifecycle.manage')
  const rule = await getRule(ctx, id)
  if (!rule.enabled) throw new DomainError('INVALID_TRANSITION', 'Enable the rule before running it.')
  const r = await executeRule(id, 'manual', { type: ctx.principal.kind === 'user' ? 'user' : 'api_key', id: principalId(ctx.principal) })
  return r ?? { matched: 0, acted: 0 }
}

// ------------------------------------------------------------------ scheduled sweeps (called by the worker and /api/internal/jobs)

/** Every enabled rule whose last run is older than `minIntervalSeconds`. */
export async function sweepRules(minIntervalSeconds = 900): Promise<{ rules: number; acted: number }> {
  const due = await withDb((tx) => tx.rows<{ id: string }>(
    `SELECT r.id FROM lifecycle_rules r JOIN buckets b ON b.id = r.bucket_id AND b.deleted_at IS NULL WHERE r.enabled AND (r.last_run_at IS NULL OR r.last_run_at < now() - ($1 || ' seconds')::interval)`, [String(minIntervalSeconds)]), { readOnly: true })
  let acted = 0
  for (const r of due) acted += (await executeRule(r.id, 'schedule'))?.acted ?? 0
  return { rules: due.length, acted }
}

/** Objects whose own expires_at (or bucket default) has passed move to the soft-deleted state. */
export async function expireObjects(): Promise<number> {
  const due = await withDb((tx) => tx.rows<{ id: string; workspace_id: string; bucket_id: string; key: string; owner_type: string; owner_id: string }>(
    `SELECT id, workspace_id, bucket_id, key, owner_type, owner_id FROM objects WHERE state = 'available' AND expires_at IS NOT NULL AND expires_at <= now() ORDER BY expires_at LIMIT 1000`), { readOnly: true })
  const byWs = new Map<string, typeof due>()
  for (const o of due) byWs.set(o.workspace_id, [...(byWs.get(o.workspace_id) ?? []), o])
  for (const [workspaceId, objs] of byWs) {
    await withDb(async (tx) => {
      const n = await softDeleteTx(tx, workspaceId, objs.map((o) => o.id), 'expired')
      for (const o of objs) {
        await enqueue(tx, { topic: 'event', payload: { name: 'object.expired', workspaceId, data: { object_id: o.id, bucket_id: o.bucket_id, key: o.key, reason: 'expires_at' } } }, workspaceId)
        await append(tx, { workspaceId, actorType: 'system', action: 'object.expired', targetType: 'object', targetId: o.id, detail: { key: o.key } })
      }
      const owners = [...new Set(objs.filter((o) => o.owner_type === 'user').map((o) => o.owner_id))]
      if (n > 0) await enqueue(tx, { topic: 'notify', payload: { workspaceId, userIds: owners, audience: owners.length ? undefined : 'admins', kind: 'expired', title: `${n} object${n === 1 ? '' : 's'} expired`, body: objs.slice(0, 3).map((o) => o.key).join(', ') } }, workspaceId)
    })
  }
  return due.length
}

/** Hard delete after the 7-day window: bytes first, then the row becomes a metadata tombstone. */
export async function purgeSoftDeleted(limit = 500): Promise<number> {
  const store = objectStore()
  const due = await withDb((tx) => tx.rows<{ id: string; workspace_id: string; storage_key: string }>(
    `SELECT id, workspace_id, storage_key FROM objects WHERE state = 'soft_deleted' AND purge_after <= now() ORDER BY purge_after LIMIT $1`, [limit]), { readOnly: true })
  for (const o of due) {
    await store.delete(o.storage_key).catch(() => {})
    await withDb(async (tx) => {
      await tx.query(`UPDATE objects SET state = 'purged', version = version + 1 WHERE id = $1 AND state = 'soft_deleted'`, [o.id])
      await append(tx, { workspaceId: o.workspace_id, actorType: 'system', action: 'object.purged', targetType: 'object', targetId: o.id })
    })
  }
  return due.length
}

/** Uploads that never finished (pending or verifying for over 24 hours) are rejected and their staging bytes removed. */
export async function abortStaleUploads(olderThanHours = 24): Promise<number> {
  const store = objectStore()
  const stale = await withDb((tx) => tx.rows<{ id: string; object_id: string }>(
    `SELECT u.id, u.object_id FROM upload_sessions u JOIN objects o ON o.id = u.object_id WHERE u.status IN ('pending','uploaded') AND u.created_at < now() - ($1 || ' hours')::interval AND o.state IN ('pending','verifying') LIMIT 500`, [String(olderThanHours)]), { readOnly: true })
  for (const s of stale) {
    await store.delete(`stg/${s.id}`).catch(() => {})
    await withDb(async (tx) => {
      await tx.query(`UPDATE upload_sessions SET status = 'expired' WHERE id = $1`, [s.id])
      await tx.query(`UPDATE objects SET state = 'rejected', reject_reason = 'upload_expired', version = version + 1 WHERE id = $1 AND state IN ('pending','verifying')`, [s.object_id])
    })
  }
  return stale.length
}

/**
 * Compares bytes to rows. Available objects whose bytes are gone become `missing` and admins are told;
 * bytes with no row older than 24 hours are removed.
 */
export async function reconcile(sampleLimit = 500): Promise<{ missing: number; orphans: number }> {
  const store = objectStore()
  const rows = await withDb((tx) => tx.rows<{ id: string; workspace_id: string; storage_key: string; key: string }>(`SELECT id, workspace_id, storage_key, key FROM objects WHERE state = 'available' ORDER BY random() LIMIT $1`, [sampleLimit]), { readOnly: true })
  let missing = 0
  for (const o of rows) {
    if (await store.head(o.storage_key)) continue
    missing++
    await withDb(async (tx) => {
      await tx.query(`UPDATE objects SET state = 'missing', version = version + 1 WHERE id = $1 AND state = 'available'`, [o.id])
      await append(tx, { workspaceId: o.workspace_id, actorType: 'system', action: 'object.missing', targetType: 'object', targetId: o.id, detail: { key: o.key } })
      await enqueue(tx, { topic: 'notify', payload: { workspaceId: o.workspace_id, audience: 'admins', kind: 'missing', title: 'An object is missing from storage', body: o.key } }, o.workspace_id)
    })
  }
  let orphans = 0
  for (const k of await store.list('w/')) {
    const known = await withDb((tx) => tx.one(`SELECT 1 FROM objects WHERE storage_key = $1`, [k]), { readOnly: true })
    const h = await store.head(k)
    if (!known && h && Date.now() - h.modifiedAt.getTime() > 24 * 3600_000) { await store.delete(k); orphans++ }
  }
  return { missing, orphans }
}
