import { newId } from '@/lib/ids'
import { tx as withDb, type Tx } from '@/lib/db'

export interface AuditEvent {
  workspaceId?: string | null
  actorUserId?: string | null
  actorType?: 'user' | 'api_key' | 'system' | 'link'
  actorId?: string | null
  action: string
  targetType?: string
  targetId?: string
  before?: unknown
  after?: unknown
  detail?: Record<string, unknown>
  ip?: string
  requestId?: string
}

// Whole-word-ish matches so ordinary fields like `passed` are not masked.
const SENSITIVE = /(^|_)(password|passwd|secret|token|hash|otp|recovery|code)($|_)|api_?key|^key$|key_hash/i

export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, SENSITIVE.test(k) ? '[redacted]' : redact(v)]))
  }
  return value
}

/** Appends inside the caller's transaction so the audit row commits or rolls back with the change it describes. */
export async function append(tx: Tx, e: AuditEvent): Promise<string> {
  const id = newId('aud')
  const detail =
    e.before === undefined && e.after === undefined && !e.detail
      ? null
      : redact({ ...(e.detail ?? {}), ...(e.before !== undefined ? { before: e.before } : {}), ...(e.after !== undefined ? { after: e.after } : {}) })
  await tx.query(
    `INSERT INTO audit_events (id, workspace_id, actor_type, actor_id, action, resource_type, resource_id, ip, request_id, detail)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [id, e.workspaceId ?? null, e.actorType ?? 'user', e.actorId ?? e.actorUserId ?? null, e.action, e.targetType ?? null, e.targetId ?? null, e.ip ?? null, e.requestId ?? null, detail ? JSON.stringify(detail) : null],
  )
  return id
}

export interface AuditRow {
  id: string; actorType: string; actorId: string | null; actorName: string | null; action: string
  resourceType: string | null; resourceId: string | null; ip: string | null; detail: Record<string, unknown> | null; at: Date
}

export interface AuditFilter { action?: string; actor?: string; resourceId?: string; ip?: string; before?: string; limit?: number }

export async function listAudit(workspaceId: string, f: AuditFilter = {}): Promise<{ rows: AuditRow[]; next: string | null }> {
  const limit = Math.min(Math.max(f.limit ?? 50, 1), 200)
  const p: unknown[] = [workspaceId]
  const where = ['a.workspace_id = $1']
  if (f.action) { p.push(f.action.endsWith('*') ? f.action.slice(0, -1) + '%' : f.action); where.push(`a.action ${f.action.endsWith('*') ? 'LIKE' : '='} $${p.length}`) }
  if (f.actor) { p.push(f.actor); where.push(`a.actor_id = $${p.length}`) }
  if (f.resourceId) { p.push(f.resourceId); where.push(`a.resource_id = $${p.length}`) }
  if (f.ip) { p.push(f.ip); where.push(`a.ip = $${p.length}`) }
  if (f.before) { p.push(f.before); where.push(`a.at < $${p.length}::timestamptz`) }
  p.push(limit + 1)
  const rows = await withDb((tx) => tx.rows<any>(
    `SELECT a.*, u.display_name AS actor_name FROM audit_events a LEFT JOIN users u ON u.id = a.actor_id AND a.actor_type = 'user'
      WHERE ${where.join(' AND ')} ORDER BY a.at DESC, a.id DESC LIMIT $${p.length}`, p), { readOnly: true })
  const page = rows.slice(0, limit).map((r): AuditRow => ({
    id: r.id, actorType: r.actor_type, actorId: r.actor_id, actorName: r.actor_name, action: r.action,
    resourceType: r.resource_type, resourceId: r.resource_id, ip: r.ip, detail: r.detail, at: r.at,
  }))
  return { rows: page, next: rows.length > limit ? page[page.length - 1]!.at.toISOString() : null }
}

export interface UserActivity { id: string; action: string; ip: string | null; createdAt: Date }

/** Account-level events (sign-ins, security changes) for one person, newest first. */
export async function listUserActivity(userId: string, limit = 30): Promise<UserActivity[]> {
  const rows = await withDb((tx) => tx.rows<any>(`SELECT id, action, ip, at FROM audit_events WHERE actor_id = $1 AND actor_type = 'user' AND workspace_id IS NULL ORDER BY at DESC, id DESC LIMIT $2`, [userId, limit]), { readOnly: true })
  return rows.map((r) => ({ id: r.id, action: r.action, ip: r.ip, createdAt: r.at }))
}
