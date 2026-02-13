import { createHmac } from 'node:crypto'
import { isIP } from 'node:net'
import { newId } from '@/lib/ids'
import { tx as withDb } from '@/lib/db'
import { decrypt, encrypt, randomToken } from '@/lib/crypto'
import { env } from '@/lib/env'
import { DomainError } from '@/lib/errors'
import { auditCtx, need } from '../workspaces/guard'
import { loadLimits } from '../workspaces'
import type { Ctx } from '../workspaces/rbac'

export const WEBHOOK_EVENTS = ['object.created', 'object.deleted', 'object.expired', 'object.rejected', 'signedurl.accessed', 'quota.threshold'] as const

export const signPayload = (secret: string, timestamp: number, body: string) => createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')

const BACKOFF_SECONDS = [60, 300, 1800, 7200, 43200, 86400]
export const MAX_DELIVERY_ATTEMPTS = BACKOFF_SECONDS.length + 1

/** Webhook targets must be https and public. Development and tests may opt in to http and loopback. */
export function assertWebhookUrl(raw: string) {
  let u: URL
  try { u = new URL(raw) } catch { throw new DomainError('VALIDATION', 'Enter a full URL, for example https://example.com/hooks/stow.', { field: 'url' }) }
  const allowPrivate = !!env().WEBHOOK_ALLOW_PRIVATE
  if (u.protocol !== 'https:' && !(allowPrivate && u.protocol === 'http:')) throw new DomainError('VALIDATION', 'Webhook URLs must use https.', { field: 'url' })
  if (u.username || u.password) throw new DomainError('VALIDATION', 'Remove credentials from the URL.', { field: 'url' })
  const host = u.hostname.replace(/^\[|\]$/g, '')
  const privateHost = host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') ||
    (isIP(host) && (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host === '::1' || /^f[cd]/i.test(host)))
  if (privateHost && !allowPrivate) throw new DomainError('VALIDATION', 'That address is private. Use a public URL.', { field: 'url' })
  return u.toString()
}

export interface EndpointRow { id: string; url: string; events: string[]; enabled: boolean; createdAt: Date; lastStatus: string | null }

export async function listEndpoints(ctx: Ctx): Promise<EndpointRow[]> {
  need(ctx, 'webhook.manage')
  const rows = await withDb((tx) => tx.rows<any>(
    `SELECT e.*, (SELECT status FROM webhook_deliveries d WHERE d.endpoint_id = e.id ORDER BY d.created_at DESC LIMIT 1) AS last_status FROM webhook_endpoints e WHERE e.workspace_id = $1 ORDER BY e.created_at`, [ctx.workspaceId]), { readOnly: true })
  return rows.map((r) => ({ id: r.id, url: r.url, events: r.events, enabled: r.enabled, createdAt: r.created_at, lastStatus: r.last_status }))
}

function validEvents(events: string[]) {
  const set = [...new Set(events)]
  if (!set.length) throw new DomainError('VALIDATION', 'Choose at least one event.', { field: 'events' })
  const bad = set.find((e) => !(WEBHOOK_EVENTS as readonly string[]).includes(e))
  if (bad) throw new DomainError('VALIDATION', `Unknown event ${bad}.`, { field: 'events' })
  return set
}

export async function createEndpoint(ctx: Ctx, input: { url: string; events: string[] }) {
  need(ctx, 'webhook.manage')
  const url = assertWebhookUrl(input.url)
  const events = validEvents(input.events)
  const secret = `whsec_${randomToken(24)}`
  const id = newId('whk')
  await withDb(async (tx) => {
    const n = (await tx.one<{ n: number }>(`SELECT count(*)::int AS n FROM webhook_endpoints WHERE workspace_id = $1`, [ctx.workspaceId]))!.n
    const limit = loadLimits(ctx).webhooks
    if (n >= limit) throw new DomainError('PLAN_LIMIT', `Your plan allows ${limit} webhook endpoint${limit === 1 ? '' : 's'}.`, { metric: 'webhooks', limit })
    await tx.query(`INSERT INTO webhook_endpoints (id, workspace_id, url, secret_enc, events) VALUES ($1,$2,$3,$4,$5)`, [id, ctx.workspaceId, url, encrypt(secret), events])
    await auditCtx(tx, ctx, { action: 'webhook.created', targetType: 'webhook', targetId: id, after: { url, events } })
  })
  return { id, secret }
}

export async function updateEndpoint(ctx: Ctx, id: string, patch: { url?: string; events?: string[]; enabled?: boolean }) {
  need(ctx, 'webhook.manage')
  await withDb(async (tx) => {
    const cur = await tx.one<any>(`SELECT * FROM webhook_endpoints WHERE id = $1 AND workspace_id = $2 FOR UPDATE`, [id, ctx.workspaceId])
    if (!cur) throw new DomainError('NOT_FOUND', 'Endpoint not found.')
    const url = patch.url ? assertWebhookUrl(patch.url) : cur.url
    const events = patch.events ? validEvents(patch.events) : cur.events
    const enabled = patch.enabled ?? cur.enabled
    await tx.query(`UPDATE webhook_endpoints SET url = $3, events = $4, enabled = $5 WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId, url, events, enabled])
    await auditCtx(tx, ctx, { action: 'webhook.updated', targetType: 'webhook', targetId: id, after: { url, events, enabled } })
  })
}

export async function deleteEndpoint(ctx: Ctx, id: string) {
  need(ctx, 'webhook.manage')
  await withDb(async (tx) => {
    const r = await tx.query(`DELETE FROM webhook_endpoints WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId])
    if (!r.rowCount) throw new DomainError('NOT_FOUND', 'Endpoint not found.')
    await auditCtx(tx, ctx, { action: 'webhook.deleted', targetType: 'webhook', targetId: id })
  })
}

/** Queues a test event for one endpoint regardless of its subscribed events. */
export async function sendTest(ctx: Ctx, id: string) {
  need(ctx, 'webhook.manage')
  await withDb(async (tx) => {
    const ep = await tx.one(`SELECT 1 FROM webhook_endpoints WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspaceId])
    if (!ep) throw new DomainError('NOT_FOUND', 'Endpoint not found.')
    await insertDelivery(tx, id, ctx.workspaceId, 'webhook.test', { message: 'This is a test event from Stow.' })
  })
}

export interface DeliveryRow { id: string; event: string; status: string; attempts: number; lastStatus: number | null; lastError: string | null; createdAt: Date; deliveredAt: Date | null }

export async function listDeliveries(ctx: Ctx, endpointId: string): Promise<DeliveryRow[]> {
  need(ctx, 'webhook.manage')
  const rows = await withDb((tx) => tx.rows<any>(`SELECT * FROM webhook_deliveries WHERE workspace_id = $1 AND endpoint_id = $2 ORDER BY created_at DESC LIMIT 25`, [ctx.workspaceId, endpointId]), { readOnly: true })
  return rows.map((r) => ({ id: r.id, event: r.event, status: r.status, attempts: r.attempts, lastStatus: r.last_status, lastError: r.last_error, createdAt: r.created_at, deliveredAt: r.delivered_at }))
}

type TxLike = Parameters<Parameters<typeof withDb>[0]>[0]

async function insertDelivery(tx: TxLike, endpointId: string, workspaceId: string, event: string, data: Record<string, unknown>) {
  const eventId = newId('evt')
  await tx.query(
    `INSERT INTO webhook_deliveries (id, endpoint_id, workspace_id, event_id, event, payload) VALUES ($1,$2,$3,$4,$5,$6)`,
    [newId('dlv'), endpointId, workspaceId, eventId, event, JSON.stringify({ id: eventId, type: event, created_at: new Date().toISOString(), workspace_id: workspaceId, data })])
}

/** Outbox handler for topic `event`: one pending delivery per subscribed endpoint. */
export async function fanOut(name: string, workspaceId: string, data: Record<string, unknown>) {
  await withDb(async (tx) => {
    const eps = await tx.rows<{ id: string }>(`SELECT id FROM webhook_endpoints WHERE workspace_id = $1 AND enabled AND $2 = ANY(events)`, [workspaceId, name])
    for (const ep of eps) await insertDelivery(tx, ep.id, workspaceId, name, data)
  })
}

/** Posts due deliveries. Safe to run from several workers. A 2xx within 10 s is success; anything else retries with backoff. */
export async function deliverDue(limit = 20): Promise<{ delivered: number; retried: number; failed: number }> {
  const due = await withDb((tx) => tx.rows<any>(
    `UPDATE webhook_deliveries d SET next_attempt_at = now() + interval '2 minutes'
      WHERE d.id IN (SELECT id FROM webhook_deliveries WHERE status = 'pending' AND next_attempt_at <= now() ORDER BY next_attempt_at LIMIT ${limit} FOR UPDATE SKIP LOCKED)
      RETURNING d.*`))
  let delivered = 0, retried = 0, failed = 0
  for (const d of due) {
    const ep = await withDb((tx) => tx.one<any>(`SELECT * FROM webhook_endpoints WHERE id = $1`, [d.endpoint_id]), { readOnly: true })
    const attempts = d.attempts + 1
    let status: number | null = null, error: string | null = null
    if (!ep) { await withDb((tx) => tx.query(`UPDATE webhook_deliveries SET status = 'failed', last_error = 'endpoint deleted' WHERE id = $1`, [d.id])); failed++; continue }
    try {
      const body = JSON.stringify(d.payload)
      const ts = Math.floor(Date.now() / 1000)
      const res = await fetch(ep.url, {
        method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10_000),
        headers: { 'content-type': 'application/json', 'user-agent': 'Stow-Webhooks/1', 'stow-event-id': d.event_id, 'stow-signature': `t=${ts},v1=${signPayload(decrypt(ep.secret_enc), ts, body)}` },
        body,
      })
      status = res.status
      if (res.status < 200 || res.status >= 300) error = `HTTP ${res.status}`
    } catch (e: any) { error = String(e?.message ?? e).slice(0, 200) }
    if (!error) {
      await withDb((tx) => tx.query(`UPDATE webhook_deliveries SET status = 'delivered', attempts = $2, last_status = $3, last_error = NULL, delivered_at = now() WHERE id = $1`, [d.id, attempts, status]))
      delivered++
    } else if (attempts >= MAX_DELIVERY_ATTEMPTS) {
      await withDb((tx) => tx.query(`UPDATE webhook_deliveries SET status = 'failed', attempts = $2, last_status = $3, last_error = $4 WHERE id = $1`, [d.id, attempts, status, error]))
      failed++
    } else {
      const wait = BACKOFF_SECONDS[attempts - 1]!
      await withDb((tx) => tx.query(`UPDATE webhook_deliveries SET attempts = $2, last_status = $3, last_error = $4, next_attempt_at = now() + ($5 || ' seconds')::interval WHERE id = $1`, [d.id, attempts, status, error, String(wait)]))
      retried++
    }
  }
  return { delivered, retried, failed }
}
