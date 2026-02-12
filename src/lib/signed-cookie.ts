import { hmacHex, safeEqual } from './crypto'
import { env } from './env'

/** Short-lived signed payloads (OAuth state, invite resume). Not encrypted: never put secrets in them. */
export function sign(payload: Record<string, unknown>, ttlSeconds: number): string {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds })).toString('base64url')
  return `${body}.${hmacHex(env().SESSION_PEPPER, body)}`
}

export function unsign<T extends Record<string, unknown>>(value: string | undefined | null): T | null {
  if (!value) return null
  const [body, sig] = value.split('.')
  if (!body || !sig || !safeEqual(hmacHex(env().SESSION_PEPPER, body), sig)) return null
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
    return typeof data.exp === 'number' && data.exp > Date.now() / 1000 ? (data as T) : null
  } catch { return null }
}
