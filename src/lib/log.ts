import { env } from './env'

const ORDER = { debug: 10, info: 20, warn: 30, error: 40 } as const
type Level = keyof typeof ORDER

/** Structured JSON lines with request/org/user ids. Never log tokens or full emails. */
export function log(level: Level, msg: string, fields: Record<string, unknown> = {}) {
  let min: Level = 'info'
  try { min = env().LOG_LEVEL } catch { /* env not ready */ }
  if (ORDER[level] < ORDER[min]) return
  const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...fields })
  ;(level === 'error' ? console.error : level === 'warn' ? console.warn : console.log)(line)
}
