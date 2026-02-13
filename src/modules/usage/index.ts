import { tx as withDb, type Tx } from '@/lib/db'
import { DomainError } from '@/lib/errors'
import { enqueue } from '../outbox'
import { formatBytes, limitsFor, type Limits, type PlanKey } from '../plans'

export type Metric = 'storage' | 'objects' | 'egress' | 'api_calls'

export interface UsageSnapshot {
  storedBytes: number
  objectCount: number
  egressBytes: number
  apiCalls: number
  limits: Limits
  period: string
}

export interface MeterView { metric: Metric; label: string; used: number; limit: number; pct: number; state: 'ok' | 'warning' | 'full'; unit: 'bytes' | 'count' }

const monthStart = () => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString().slice(0, 10)
export const currentPeriod = () => monthStart().slice(0, 7)

/** Bytes that count against the storage quota: everything not soft-deleted, rejected or purged. */
const LIVE = `('pending','verifying','available','missing')`

export async function stored(tx: Tx, workspaceId: string) {
  const r = await tx.one<{ bytes: number; n: number }>(
    `SELECT COALESCE(sum(CASE WHEN state = 'available' THEN size_bytes ELSE 0 END),0)::bigint AS bytes, count(*)::int AS n FROM objects WHERE workspace_id = $1 AND state IN ${LIVE}`, [workspaceId])
  return { bytes: Number(r!.bytes), objects: r!.n }
}

export async function getUsage(workspaceId: string, plan: PlanKey, override?: Partial<Limits> | null): Promise<UsageSnapshot> {
  return withDb(async (tx) => {
    const s = await stored(tx, workspaceId)
    const m = await tx.one<{ egress: number; calls: number }>(
      `SELECT COALESCE(sum(egress_bytes),0)::bigint AS egress, COALESCE(sum(api_calls),0)::bigint AS calls FROM usage_daily WHERE workspace_id = $1 AND day >= $2::date`, [workspaceId, monthStart()])
    return { storedBytes: s.bytes, objectCount: s.objects, egressBytes: Number(m!.egress), apiCalls: Number(m!.calls), limits: limitsFor(plan, override), period: currentPeriod() }
  }, { readOnly: true })
}

export function meters(u: UsageSnapshot): MeterView[] {
  const row = (metric: Metric, label: string, used: number, limit: number, unit: 'bytes' | 'count'): MeterView => {
    const pct = limit > 0 ? used / limit : 0
    return { metric, label, used, limit, pct, state: pct >= 1 ? 'full' : pct >= 0.8 ? 'warning' : 'ok', unit }
  }
  return [
    row('storage', 'Storage', u.storedBytes, u.limits.storageBytes, 'bytes'),
    row('objects', 'Objects', u.objectCount, u.limits.objects, 'count'),
    row('egress', 'Egress this month', u.egressBytes, u.limits.egressBytes, 'bytes'),
    row('api_calls', 'API calls this month', u.apiCalls, u.limits.apiCalls, 'count'),
  ]
}

/** Serialises quota-sensitive writes per workspace. Held until the surrounding transaction ends. */
export const lockWorkspace = (tx: Tx, workspaceId: string) => tx.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [workspaceId])

/** Check-and-reserve for a new object: runs under the workspace lock so concurrent uploads cannot both squeeze under the limit. */
export async function assertCanStore(tx: Tx, workspaceId: string, limits: Limits, addBytes: number) {
  await lockWorkspace(tx, workspaceId)
  const cur = await tx.one<{ bytes: number; n: number; reserved: number }>(
    `SELECT COALESCE(sum(CASE WHEN state = 'available' THEN size_bytes ELSE 0 END),0)::bigint AS bytes,
            COALESCE(sum(CASE WHEN state IN ('pending','verifying') THEN COALESCE((SELECT declared_size FROM upload_sessions u WHERE u.object_id = objects.id ORDER BY u.created_at DESC LIMIT 1),0) ELSE 0 END),0)::bigint AS reserved,
            count(*)::int AS n FROM objects WHERE workspace_id = $1 AND state IN ${LIVE}`, [workspaceId])
  const used = Number(cur!.bytes) + Number(cur!.reserved)
  if (used + addBytes > limits.storageBytes) throw new DomainError('QUOTA_EXCEEDED', `This upload would exceed your ${formatBytes(limits.storageBytes)} storage quota.`, { metric: 'storage', limit: limits.storageBytes, used })
  if (cur!.n + 1 > limits.objects) throw new DomainError('QUOTA_EXCEEDED', `Your plan allows ${limits.objects.toLocaleString('en')} objects.`, { metric: 'objects', limit: limits.objects, used: cur!.n })
}

/** Refreshes today's storage snapshot, the series Analytics draws. */
export async function snapshotStorage(tx: Tx, workspaceId: string) {
  const s = await stored(tx, workspaceId)
  await tx.query(
    `INSERT INTO usage_daily (workspace_id, day, stored_bytes, object_count, snapped) VALUES ($1, (now() AT TIME ZONE 'UTC')::date, $2, $3, true)
     ON CONFLICT (workspace_id, day) DO UPDATE SET stored_bytes = EXCLUDED.stored_bytes, object_count = EXCLUDED.object_count, snapped = true`, [workspaceId, s.bytes, s.objects])
}

export async function recordUpload(tx: Tx, workspaceId: string) {
  await tx.query(
    `INSERT INTO usage_daily (workspace_id, day, uploads) VALUES ($1, (now() AT TIME ZONE 'UTC')::date, 1)
     ON CONFLICT (workspace_id, day) DO UPDATE SET uploads = usage_daily.uploads + 1`, [workspaceId])
}

export async function recordEgress(workspaceId: string, bytes: number) {
  await withDb((tx) => tx.query(
    `INSERT INTO usage_daily (workspace_id, day, egress_bytes) VALUES ($1, (now() AT TIME ZONE 'UTC')::date, $2)
     ON CONFLICT (workspace_id, day) DO UPDATE SET egress_bytes = usage_daily.egress_bytes + EXCLUDED.egress_bytes`, [workspaceId, bytes]))
}

export async function recordApiCall(workspaceId: string) {
  await withDb((tx) => tx.query(
    `INSERT INTO usage_daily (workspace_id, day, api_calls) VALUES ($1, (now() AT TIME ZONE 'UTC')::date, 1)
     ON CONFLICT (workspace_id, day) DO UPDATE SET api_calls = usage_daily.api_calls + 1`, [workspaceId]))
}

/** Refuses a download that would start beyond the monthly egress quota. */
export async function assertEgressAvailable(workspaceId: string, plan: PlanKey, override?: Partial<Limits> | null) {
  const u = await getUsage(workspaceId, plan, override)
  if (u.egressBytes >= u.limits.egressBytes) throw new DomainError('QUOTA_EXCEEDED', 'The monthly egress quota for this workspace is used up.', { metric: 'egress', limit: u.limits.egressBytes, used: u.egressBytes })
}

export async function assertApiCallsAvailable(workspaceId: string, plan: PlanKey, override?: Partial<Limits> | null) {
  const u = await getUsage(workspaceId, plan, override)
  if (u.apiCalls >= u.limits.apiCalls) throw new DomainError('QUOTA_EXCEEDED', 'The monthly API call quota for this workspace is used up.', { metric: 'api_calls', limit: u.limits.apiCalls, used: u.apiCalls })
}

export const THRESHOLDS = [80, 100] as const

/**
 * Fires each (metric, threshold, month) once: an in-app notification for admins plus a quota.threshold webhook event.
 * Safe to call after any usage change.
 */
export async function checkQuotaAlerts(workspaceId: string, plan: PlanKey, override?: Partial<Limits> | null) {
  const u = await getUsage(workspaceId, plan, override)
  for (const m of meters(u)) {
    for (const t of THRESHOLDS) {
      if (m.pct * 100 < t) continue
      await withDb(async (tx) => {
        const ins = await tx.query(`INSERT INTO quota_alerts (workspace_id, metric, threshold, period) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [workspaceId, m.metric, t, u.period])
        if (!ins.rowCount) return
        const title = t >= 100 ? `${m.label}: quota reached` : `${m.label}: ${t}% of quota used`
        await enqueue(tx, { topic: 'notify', payload: { workspaceId, audience: 'admins', kind: 'quota', title, body: `${m.unit === 'bytes' ? formatBytes(m.used) : m.used.toLocaleString('en')} of ${m.unit === 'bytes' ? formatBytes(m.limit) : m.limit.toLocaleString('en')} used.` } }, workspaceId)
        await enqueue(tx, { topic: 'event', payload: { name: 'quota.threshold', workspaceId, data: { metric: m.metric, threshold: t, used: m.used, limit: m.limit, period: u.period } } }, workspaceId)
      })
    }
  }
}

export interface SeriesPoint { day: string; egressBytes: number; apiCalls: number; storedBytes: number; objectCount: number; uploads: number }

/** Dense daily series for the last `days` days. Stored bytes carry forward when a day has no snapshot. */
export async function usageSeries(workspaceId: string, days: 7 | 14 | 30 | 90): Promise<SeriesPoint[]> {
  const rows = await withDb((tx) => tx.rows<any>(
    `SELECT day::text AS day, egress_bytes, api_calls, stored_bytes, object_count, uploads, snapped FROM usage_daily WHERE workspace_id = $1 AND day > (now() AT TIME ZONE 'UTC')::date - $2::int ORDER BY day`, [workspaceId, days]), { readOnly: true })
  const prior = await withDb((tx) => tx.one<any>(`SELECT stored_bytes, object_count FROM usage_daily WHERE workspace_id = $1 AND snapped AND day <= (now() AT TIME ZONE 'UTC')::date - $2::int ORDER BY day DESC LIMIT 1`, [workspaceId, days]), { readOnly: true })
  const by = new Map(rows.map((r) => [r.day as string, r]))
  const out: SeriesPoint[] = []
  let lastBytes = Number(prior?.stored_bytes ?? 0), lastObjs = Number(prior?.object_count ?? 0)
  const today = new Date()
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i)).toISOString().slice(0, 10)
    const r = by.get(d)
    if (r?.snapped) { lastBytes = Number(r.stored_bytes); lastObjs = Number(r.object_count) }
    out.push({ day: d, egressBytes: Number(r?.egress_bytes ?? 0), apiCalls: Number(r?.api_calls ?? 0), storedBytes: lastBytes, objectCount: lastObjs, uploads: Number(r?.uploads ?? 0) })
  }
  return out
}

/** Nightly drift correction: recompute today's storage snapshot from the objects table. */
export async function rebuildCounters(workspaceId: string) {
  await withDb((tx) => snapshotStorage(tx, workspaceId))
}
