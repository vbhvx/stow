
/** Ephemeral state only: rate limits, permission cache, soft counters. Nothing authoritative lives here. */
export interface KeyValue {
  get(key: string): Promise<string | null>
  set(key: string, value: string, ttlSeconds?: number): Promise<void>
  del(...keys: string[]): Promise<void>
  /** Atomic increment; sets the TTL when the key is created. Returns the new value. */
  incr(key: string, ttlSeconds?: number): Promise<number>
  /** Atomic increment by `by`; sets the TTL when the key is created. Returns the new value. */
  incrBy(key: string, by: number, ttlSeconds?: number): Promise<number>
  /** Read-and-reset, used to flush soft counters. */
  getdel(key: string): Promise<string | null>
  scan(prefix: string): Promise<string[]>
}

class MemoryKV implements KeyValue {
  private m = new Map<string, { v: string; exp: number | null }>()
  private live(key: string) {
    const e = this.m.get(key)
    if (!e) return undefined
    if (e.exp !== null && e.exp <= Date.now()) { this.m.delete(key); return undefined }
    return e
  }
  async get(key: string) { return this.live(key)?.v ?? null }
  async set(key: string, value: string, ttl?: number) { this.m.set(key, { v: value, exp: ttl ? Date.now() + ttl * 1000 : null }) }
  async del(...keys: string[]) { keys.forEach((k) => this.m.delete(k)) }
  async incr(key: string, ttl?: number) {
    const e = this.live(key)
    const n = (e ? Number(e.v) : 0) + 1
    this.m.set(key, { v: String(n), exp: e ? e.exp : ttl ? Date.now() + ttl * 1000 : null })
    return n
  }
  async incrBy(key: string, by: number, ttl?: number) {
    const e = this.live(key)
    const n = (e ? Number(e.v) : 0) + by
    this.m.set(key, { v: String(n), exp: e ? e.exp : ttl ? Date.now() + ttl * 1000 : null })
    return n
  }
  async getdel(key: string) { const v = (this.live(key)?.v) ?? null; this.m.delete(key); return v }
  async scan(prefix: string) { return [...this.m.keys()].filter((k) => k.startsWith(prefix) && this.live(k)) }
}

const g = globalThis as typeof globalThis & { __stowKV?: KeyValue }

export function kv(): KeyValue {
  if (g.__stowKV) return g.__stowKV
  g.__stowKV = new MemoryKV()
  return g.__stowKV
}

/** KV is best-effort: callers choose fail-open or fail-closed explicitly. */
export async function safely<T>(op: () => Promise<T>, fallback: T): Promise<T> {
  try { return await op() } catch { return fallback }
}
