import { hash, verify } from '@node-rs/argon2'
import { createHash } from 'node:crypto'
import { DomainError } from '@/lib/errors'

// Argon2id: 19 MiB, t=2, p=1 (OWASP minimum, tuned upward in production).
const OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1, algorithm: 2 as const }

export const hashPassword = (pw: string) => hash(pw, OPTS)

export async function verifyPassword(stored: string | null, pw: string): Promise<boolean> {
  // Verify against a dummy hash when the account has none so timing does not reveal which emails exist.
  const target = stored ?? DUMMY_HASH
  try { return (await verify(target, pw)) && stored !== null } catch { return false }
}

let DUMMY_HASH = '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$jGZZVfSuCKFtZ7cO9Sy7Ir0X8VkCqBQ7e5WqKeBSkAk'

export const needsRehash = (stored: string) => !stored.includes(`m=${OPTS.memoryCost},t=${OPTS.timeCost},p=${OPTS.parallelism}`)

export function assertPasswordPolicy(pw: string) {
  if (pw.length < 8) throw new DomainError('VALIDATION', 'Use at least 8 characters.', { field: 'password' })
  if (pw.length > 128) throw new DomainError('VALIDATION', 'Use at most 128 characters.', { field: 'password' })
}

/** k-anonymity range query: only the first 5 hex chars of the SHA-1 leave the server. Fails open with a log line. */
export async function assertNotBreached(pw: string): Promise<void> {
  if (process.env.NODE_ENV === 'test' || process.env.HIBP_DISABLED === '1') return
  const sha1 = createHash('sha1').update(pw).digest('hex').toUpperCase()
  const prefix = sha1.slice(0, 5)
  const suffix = sha1.slice(5)
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, { headers: { 'Add-Padding': 'true' }, signal: AbortSignal.timeout(3000) })
    if (!res.ok) throw new Error(`hibp ${res.status}`)
    const body = await res.text()
    const hit = body.split('\n').some((l) => { const [s, c] = l.trim().split(':'); return s === suffix && Number(c) > 0 })
    if (hit) throw new DomainError('VALIDATION', 'That password appears in a known data breach. Choose a different one.', { field: 'password' })
  } catch (e) {
    if (e instanceof DomainError) throw e
    console.warn('[hibp] check skipped:', (e as Error).message)
  }
}

export async function initDummy() { DUMMY_HASH = await hashPassword('stow-dummy-password') }
void initDummy()
