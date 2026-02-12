/** Magic-byte content sniffing. Only well-known binary formats are recognised; everything else returns null. */
const SIGNATURES: { type: string; match: (b: Uint8Array) => boolean }[] = [
  { type: 'image/png', match: (b) => starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { type: 'image/jpeg', match: (b) => starts(b, [0xff, 0xd8, 0xff]) },
  { type: 'image/gif', match: (b) => ascii(b, 0, 'GIF87a') || ascii(b, 0, 'GIF89a') },
  { type: 'image/webp', match: (b) => ascii(b, 0, 'RIFF') && ascii(b, 8, 'WEBP') },
  { type: 'application/pdf', match: (b) => ascii(b, 0, '%PDF-') },
  { type: 'application/zip', match: (b) => starts(b, [0x50, 0x4b, 0x03, 0x04]) || starts(b, [0x50, 0x4b, 0x05, 0x06]) },
  { type: 'application/gzip', match: (b) => starts(b, [0x1f, 0x8b]) },
  { type: 'audio/mpeg', match: (b) => ascii(b, 0, 'ID3') || starts(b, [0xff, 0xfb]) },
  { type: 'image/x-icon', match: (b) => starts(b, [0, 0, 1, 0]) },
]

function starts(b: Uint8Array, sig: number[]) { return b.length >= sig.length && sig.every((v, i) => b[i] === v) }
function ascii(b: Uint8Array, at: number, s: string) { return b.length >= at + s.length && [...s].every((c, i) => b[at + i] === c.charCodeAt(0)) }

export function sniffType(head: Uint8Array): string | null {
  return SIGNATURES.find((s) => s.match(head))?.type ?? null
}

/** Types that are the same family for the purposes of "declared vs sniffed". Office documents and jars are zip containers. */
const ZIP_FAMILY = /^application\/(zip|x-zip-compressed|epub\+zip|java-archive|vnd\.openxmlformats-officedocument\..+|vnd\.oasis\.opendocument\..+)$/

export function canonicalType(t: string): string {
  const base = t.split(';')[0]!.trim().toLowerCase()
  if (base === 'image/jpg' || base === 'image/pjpeg') return 'image/jpeg'
  if (base === 'audio/mp3') return 'audio/mpeg'
  if (base === 'image/vnd.microsoft.icon') return 'image/x-icon'
  if (ZIP_FAMILY.test(base)) return 'application/zip'
  if (base === 'application/x-gzip') return 'application/gzip'
  return base
}

/**
 * A declared type is acceptable when the sniffed signature agrees with it. Unknown signatures (plain text, JSON, CSV)
 * cannot be disproved, except that a declared binary format with no matching magic bytes is a mismatch.
 */
export function typeMatches(declared: string, head: Uint8Array): { ok: boolean; sniffed: string | null } {
  const d = canonicalType(declared)
  const sniffed = sniffType(head)
  if (sniffed) return { ok: canonicalType(sniffed) === d || d === 'application/octet-stream', sniffed }
  const binaryKnown = SIGNATURES.some((s) => canonicalType(s.type) === d)
  return { ok: !binaryKnown, sniffed: null }
}

/** MIME allow-list match. Entries may be exact (`image/png`) or a wildcard family (`image/*`). */
export function mimeAllowed(allowed: string[], type: string): boolean {
  if (allowed.length === 0) return true
  const t = canonicalType(type)
  return allowed.some((a) => { const x = a.toLowerCase(); return x === t || (x.endsWith('/*') && t.startsWith(x.slice(0, -1))) })
}
