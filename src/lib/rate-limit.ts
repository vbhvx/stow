import { kv, safely } from './integrations/kv'
import { DomainError } from './errors'

export interface RateResult { allowed: boolean; limit: number; remaining: number; resetSeconds: number }

/**
 * Sliding-window counter (weighted previous window). Approximate by design.
 * `failOpen: false` is used for auth endpoints: if the store is down we deny rather than allow unbounded guessing.
 */
export async function rateLimit(scope: string, id: string, limit: number, windowSeconds: number, opts: { failOpen?: boolean } = {}): Promise<RateResult> {
  const failOpen = opts.failOpen ?? true
  const now = Date.now()
  const win = Math.floor(now / 1000 / windowSeconds)
  const elapsed = (now / 1000 - win * windowSeconds) / windowSeconds
  const cur = `rl:${scope}:${id}:${win}`
  const prev = `rl:${scope}:${id}:${win - 1}`
  try {
    const [count, prevRaw] = await Promise.all([kv().incr(cur, windowSeconds * 2), kv().get(prev)])
    const weighted = count + Number(prevRaw ?? 0) * (1 - elapsed)
    const resetSeconds = Math.max(1, Math.ceil(windowSeconds * (1 - elapsed)))
    return { allowed: weighted <= limit, limit, remaining: Math.max(0, Math.floor(limit - weighted)), resetSeconds }
  } catch {
    return { allowed: failOpen, limit, remaining: failOpen ? limit : 0, resetSeconds: windowSeconds }
  }
}

export async function enforceRateLimit(scope: string, id: string, limit: number, windowSeconds: number, opts: { failOpen?: boolean } = {}) {
  const r = await rateLimit(scope, id, limit, windowSeconds, opts)
  if (!r.allowed) throw new DomainError('RATE_LIMITED', 'Too many requests. Try again shortly.', { retryAfter: r.resetSeconds })
  return r
}

export { safely }
