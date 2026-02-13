import { tx as withDb } from '@/lib/db'
import { drain } from '../outbox'
import { deliverDue } from '../webhooks'
import { abortStaleUploads, expireObjects, purgeSoftDeleted, reconcile, sweepRules } from '../lifecycle'
import { renewDueSubscriptions } from '../billing'
import { rebuildCounters } from '../usage'

export interface JobReport { job: string; result: unknown }
export type Task = 'minute' | 'lifecycle' | 'hourly' | 'nightly'
export const TASKS: Task[] = ['minute', 'lifecycle', 'hourly', 'nightly']

/** Every minute: queue, webhooks, objects past their own expiry. */
export async function runMinuteJobs(): Promise<JobReport[]> {
  return [
    { job: 'outbox.drain', result: await drain(100) },
    { job: 'webhooks.deliver', result: await deliverDue(50) },
    { job: 'objects.expire', result: await expireObjects() },
  ]
}

/** Every 15 minutes: enabled lifecycle rules. */
export async function runLifecycleJobs(): Promise<JobReport[]> {
  return [{ job: 'lifecycle.sweep', result: await sweepRules(900) }]
}

export async function runHourlyJobs(): Promise<JobReport[]> {
  return [
    { job: 'objects.purge_soft_deleted', result: await purgeSoftDeleted() },
    { job: 'uploads.abort_stale', result: await abortStaleUploads() },
  ]
}

/** Nightly: drift correction, renewals, reconciliation and housekeeping. */
export async function runNightlyJobs(): Promise<JobReport[]> {
  const out: JobReport[] = []
  const ws = await withDb((tx) => tx.rows<{ id: string }>(`SELECT id FROM workspaces WHERE status = 'active'`), { readOnly: true })
  for (const w of ws) await rebuildCounters(w.id)
  out.push({ job: 'usage.rebuild_counters', result: ws.length })
  out.push({ job: 'billing.renew', result: await renewDueSubscriptions() })
  out.push({ job: 'storage.reconcile', result: await reconcile() })
  out.push({ job: 'housekeeping', result: await housekeeping() })
  return out
}

/** Retention: jobs and outbox 14 days after completion, sessions 30 days after expiry, access events 90 days, audit 400 days, dev mail 14 days. */
export async function housekeeping() {
  return withDb(async (tx) => ({
    outbox: (await tx.query(`DELETE FROM outbox WHERE processed_at < now() - interval '14 days'`)).rowCount,
    sessions: (await tx.query(`DELETE FROM sessions WHERE expires_at < now() - interval '30 days'`)).rowCount,
    access: (await tx.query(`DELETE FROM access_events WHERE at < now() - interval '90 days'`)).rowCount,
    audit: (await tx.query(`DELETE FROM audit_events WHERE at < now() - interval '400 days'`)).rowCount,
    mail: (await tx.query(`DELETE FROM dev_mail WHERE created_at < now() - interval '14 days'`)).rowCount,
  }))
}

export async function runTask(t: Task): Promise<JobReport[]> {
  switch (t) {
    case 'minute': return runMinuteJobs()
    case 'lifecycle': return runLifecycleJobs()
    case 'hourly': return runHourlyJobs()
    case 'nightly': return runNightlyJobs()
  }
}
