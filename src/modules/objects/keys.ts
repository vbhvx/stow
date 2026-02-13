import { DomainError } from '@/lib/errors'

/** NFC, trimmed. Rejects leading slash, `..` or `.` segments, empty segments, control characters and keys over 1024 UTF-8 bytes. */
export function normalizeKey(raw: string): string {
  const key = String(raw ?? '').normalize('NFC').trim()
  const bad = (m: string) => new DomainError('VALIDATION', m, { field: 'key' })
  if (!key) throw bad('Enter an object key, for example reports/2027/q1.pdf.')
  if (new TextEncoder().encode(key).length > 1024) throw bad('Keys can be at most 1024 bytes.')
  if (key.startsWith('/')) throw bad('Keys cannot start with a slash.')
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(key)) throw bad('Keys cannot contain control characters or backslashes.')
  const parts = key.split('/')
  if (parts.some((p, i) => p === '' && i !== parts.length - 1) || parts.some((p) => p === '.' || p === '..')) throw bad('Keys cannot contain empty, . or .. segments.')
  if (key.endsWith('/')) throw bad('A key names a file, so it cannot end with a slash.')
  return key
}

export function validateMetadata(input: unknown): Record<string, string> {
  if (input == null) return {}
  if (typeof input !== 'object' || Array.isArray(input)) throw new DomainError('VALIDATION', 'Metadata must be an object of text values.', { field: 'metadata' })
  const out: Record<string, string> = {}
  const entries = Object.entries(input as Record<string, unknown>)
  if (entries.length > 20) throw new DomainError('VALIDATION', 'At most 20 metadata keys.', { field: 'metadata' })
  for (const [k, v] of entries) {
    const key = k.trim().toLowerCase()
    if (!/^[a-z0-9][a-z0-9_.-]{0,63}$/.test(key)) throw new DomainError('VALIDATION', `Metadata key "${k}" must be 1 to 64 lowercase letters, numbers, dots, dashes or underscores.`, { field: 'metadata' })
    if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') throw new DomainError('VALIDATION', `Metadata value for "${k}" must be text.`, { field: 'metadata' })
    out[key] = String(v)
  }
  if (new TextEncoder().encode(JSON.stringify(out)).length > 2048) throw new DomainError('VALIDATION', 'Metadata can be at most 2 KB in total.', { field: 'metadata' })
  return out
}

export function validateTags(input: unknown): string[] {
  if (input == null) return []
  if (!Array.isArray(input)) throw new DomainError('VALIDATION', 'Tags must be a list.', { field: 'tags' })
  const tags = [...new Set(input.map((t) => String(t).trim().toLowerCase()).filter(Boolean))]
  if (tags.length > 10) throw new DomainError('VALIDATION', 'At most 10 tags.', { field: 'tags' })
  for (const t of tags) if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(t)) throw new DomainError('VALIDATION', `Tag "${t}" must be 1 to 32 lowercase letters, numbers, dashes or underscores.`, { field: 'tags' })
  return tags
}

export function validateContentType(v: unknown): string {
  const t = String(v ?? '').trim().toLowerCase()
  if (!/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*(;.*)?$/.test(t) || t.length > 200) throw new DomainError('VALIDATION', 'Enter a content type such as image/png.', { field: 'contentType' })
  return t
}

export const fileName = (key: string) => key.slice(key.lastIndexOf('/') + 1)

/** Types a browser may render. Anything else is always sent as an attachment from the delivery origin. */
const INLINE_SAFE = /^(image\/(png|jpeg|gif|webp|x-icon)|application\/pdf|text\/plain|audio\/|video\/)/
export const inlineAllowed = (type: string) => INLINE_SAFE.test(type)
