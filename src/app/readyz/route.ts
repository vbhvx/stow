import { withGlobalTx } from '@/lib/db'
import { kv, safely } from '@/lib/integrations/kv'
import { queueStats } from '@/modules/outbox'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Readiness: database, key-value store, and dead jobs. 503 lists the failing checks by name only. */
export async function GET() {
  const failing: string[] = []
  const check = async (name: string, fn: () => Promise<boolean>) => {
    try { if (!(await fn())) failing.push(name) } catch { failing.push(name) }
  }
  await Promise.all([
    check('database', async () => (await withGlobalTx((tx) => tx.one<{ ok: number }>('SELECT 1 AS ok'), { readOnly: true }))?.ok === 1),
    check('kv', async () => {
      const key = `readyz:${Date.now()}`
      await kv().set(key, '1', 30)
      const v = await safely(() => kv().get(key), null)
      await safely(() => kv().del(key), undefined)
      return v === '1'
    }),
    check('queue', async () => (await queueStats()).dead < 50),
  ])
  const headers = { 'Cache-Control': 'no-store' }
  return failing.length
    ? Response.json({ status: 'unavailable', failing }, { status: 503, headers })
    : Response.json({ status: 'ok' }, { headers })
}
