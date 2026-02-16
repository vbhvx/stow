import { config } from 'dotenv'
config({ path: '.env.local' })
config()

const { runTask } = await import('../src/modules/jobs')

/** Standalone worker: the same job code the API process uses, on timers. Safe to run several: every job locks its rows. */
const schedule: [string, number][] = [['minute', 20_000], ['lifecycle', 15 * 60_000], ['hourly', 60 * 60_000], ['nightly', 24 * 60 * 60_000]]
let stopping = false

async function tick(task: 'minute' | 'lifecycle' | 'hourly' | 'nightly') {
  if (stopping) return
  try {
    const started = Date.now()
    const reports = await runTask(task)
    console.log(JSON.stringify({ ts: new Date().toISOString(), level: 'info', msg: 'job', task, ms: Date.now() - started, reports }))
  } catch (e) {
    console.error(JSON.stringify({ ts: new Date().toISOString(), level: 'error', msg: 'job failed', task, error: String((e as Error).message) }))
  }
}

for (const [task, every] of schedule) {
  void tick(task as 'minute')
  setInterval(() => void tick(task as 'minute'), every).unref?.()
}
process.on('SIGTERM', () => { stopping = true; setTimeout(() => process.exit(0), 500) })
process.on('SIGINT', () => { stopping = true; setTimeout(() => process.exit(0), 500) })
setInterval(() => {}, 1 << 30)
console.log(JSON.stringify({ ts: new Date().toISOString(), level: 'info', msg: 'worker started' }))
