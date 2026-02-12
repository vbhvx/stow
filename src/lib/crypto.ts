import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { env } from './env'

export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex')

/** Opaque URL-safe secret with 256 bits of entropy. */
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url')

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  return ab.length === bb.length && timingSafeEqual(ab, bb)
}

/** Tokens are stored only as peppered hashes. */
export const hashToken = (raw: string) => sha256(`${env().SESSION_PEPPER}:${raw}`)

export const hmacHex = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex')

// AES-256-GCM with a key-id prefix so ENCRYPTION_KEY can rotate: "k1.<iv>.<tag>.<ciphertext>".
const KEY_ID = 'k1'
const key = () => createHash('sha256').update(env().ENCRYPTION_KEY).digest()

export function encrypt(plain: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key(), iv)
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return [KEY_ID, iv.toString('base64url'), c.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.')
}

export function decrypt(payload: string): string {
  const [kid, iv, tag, ct] = payload.split('.')
  if (kid !== KEY_ID || !iv || !tag || !ct) throw new Error('unsupported ciphertext')
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'))
  d.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8')
}
