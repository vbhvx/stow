import { newId } from '@/lib/ids'
import { tx as withDb, type Tx } from '@/lib/db'
import { emailSender, type OutgoingMail } from '@/lib/integrations/email'

export type OutboxTopic =
  | { topic: 'email.send'; payload: OutgoingMail }
  | { topic: 'notify'; payload: NotifyPayload }
  | { topic: 'event'; payload: { name: string; workspaceId: string; data: Record<string, unknown> } }
  | { topic: 'verify_upload'; payload: { objectId: string } }

export interface NotifyPayload {
  workspaceId: string
  userIds?: string[]
  /** Everyone with at least this role. */
  audience?: 'admins' | 'owners' | 'members'
  kind: string
  title: string
  body?: string
  data?: Record<string, unknown>
}

/** Written inside the caller's transaction: the effect is queued if and only if the change commits. */
export async function enqueue(tx: Tx, job: OutboxTopic, workspaceId?: string | null, delaySeconds = 0): Promise<void> {
  await tx.query(
    `INSERT INTO outbox (id, topic, workspace_id, payload, available_at) VALUES ($1,$2,$3,$4, now() + ($5 || ' seconds')::interval)`,
    [newId('obx'), job.topic, workspaceId ?? null, JSON.stringify(job.payload), String(delaySeconds)],
  )
}

const MAX_ATTEMPTS = 8
const backoffSeconds = (attempt: number) => Math.random() * Math.min(3600, 5 * 2 ** attempt)

type Handler = (payload: any, workspaceId: string | null) => Promise<void>
const handlers = new Map<string, Handler>()
/** Modules register job handlers in ./register so the outbox stays free of imports from modules that enqueue into it. */
export const registerHandler = (topic: string, h: Handler) => { handlers.set(topic, h) }

async function handle(topic: string, payload: any, workspaceId: string | null) {
  if (topic === 'email.send') return emailSender().send(payload as OutgoingMail)
  await import('./register')
  const h = handlers.get(topic)
  if (!h) throw new Error(`unknown topic ${topic}`)
  return h(payload, workspaceId)
}

export interface DrainResult { processed: number; failed: number }

/** Leases due jobs with SKIP LOCKED so several workers can run safely. */
export async function drain(limit = 25): Promise<DrainResult> {
  const jobs = await withDb((tx) =>
    tx.rows<{ id: string; topic: string; workspace_id: string | null; payload: unknown; attempts: number; sequence: number }>(
      `UPDATE outbox SET leased_until = now() + interval '60 seconds'
       WHERE id IN (
         SELECT id FROM outbox WHERE processed_at IS NULL AND attempts < ${MAX_ATTEMPTS} AND available_at <= now()
           AND (leased_until IS NULL OR leased_until < now())
         ORDER BY sequence LIMIT ${limit} FOR UPDATE SKIP LOCKED)
       RETURNING id, topic, workspace_id, payload, attempts, sequence`))
  let processed = 0, failed = 0
  for (const job of jobs.sort((a, b) => a.sequence - b.sequence)) {
    try {
      await handle(job.topic, job.payload, job.workspace_id)
      await withDb((tx) => tx.query('UPDATE outbox SET processed_at = now(), leased_until = NULL WHERE id = $1', [job.id]))
      processed++
    } catch (e: any) {
      failed++
      await withDb((tx) => tx.query(
        `UPDATE outbox SET attempts = attempts + 1, last_error = $2, leased_until = NULL, available_at = now() + ($3 || ' seconds')::interval WHERE id = $1`,
        [job.id, String(e?.message ?? e).slice(0, 500), String(backoffSeconds(job.attempts + 1))]))
    }
  }
  return { processed, failed }
}

let draining = false
/** Best effort inline processing after a request; the worker process is the durable path. */
export function drainSoon() {
  if (draining || process.env.WORKER_INLINE === '0') return
  draining = true
  setTimeout(() => { drain().catch(() => {}).finally(() => { draining = false }) }, 30)
}

export async function queueStats() {
  const r = await withDb((tx) => tx.one<{ pending: number; dead: number }>(
    `SELECT count(*) FILTER (WHERE processed_at IS NULL AND attempts < ${MAX_ATTEMPTS})::int AS pending,
            count(*) FILTER (WHERE processed_at IS NULL AND attempts >= ${MAX_ATTEMPTS})::int AS dead FROM outbox`), { readOnly: true })
  return r!
}
