import { NextResponse } from 'next/server'
import { tx } from '@/lib/db'
import { objectStore } from '@/lib/storage'

export const dynamic = 'force-dynamic'

/** Readiness: Postgres answers and the object store is reachable. */
export async function GET() {
  const checks = { database: false, storage: false }
  try { await tx((t) => t.query('SELECT 1'), { readOnly: true }); checks.database = true } catch { /* reported below */ }
  try { await objectStore().head('stg/ready-probe'); checks.storage = true } catch { /* reported below */ }
  const ok = checks.database && checks.storage
  return NextResponse.json({ status: ok ? 'ready' : 'degraded', checks }, { status: ok ? 200 : 503 })
}
