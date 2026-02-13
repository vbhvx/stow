import { NextResponse, type NextRequest } from 'next/server'
import { env } from '@/lib/env'
import { safeEqual } from '@/lib/crypto'
import { runTask, TASKS, type Task } from '@/modules/jobs'

export const dynamic = 'force-dynamic'

/** Scheduler hook (cron or the worker). POST /api/internal/jobs?task=minute|lifecycle|hourly|nightly with the CRON_SECRET bearer. */
export async function POST(req: NextRequest) {
  const secret = env().CRON_SECRET
  if (!secret) return NextResponse.json({ error: 'jobs endpoint is not configured' }, { status: 503 })
  const given = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '')?.[1] ?? ''
  if (!safeEqual(given, secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const task = req.nextUrl.searchParams.get('task') as Task | null
  if (!task || !TASKS.includes(task)) return NextResponse.json({ error: `task must be one of ${TASKS.join(', ')}` }, { status: 400 })
  return NextResponse.json({ task, reports: await runTask(task) })
}
