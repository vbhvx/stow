import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LocalDiskStore } from '@/lib/storage/local-disk'
import { ObjectTooLargeError } from '@/lib/storage/types'
import { canonicalType, mimeAllowed, sniffType, typeMatches } from '@/lib/storage/sniff'
import { normalizeKey, validateMetadata, validateTags } from '@/modules/objects/keys'
import { sha256 } from '../helpers'

const store = () => new LocalDiskStore(mkdtempSync(join(tmpdir(), 'stow-unit-')))
const read = async (s: ReadableStream<Uint8Array>) => Buffer.concat(await Array.fromAsync(s as any as AsyncIterable<Uint8Array>)).toString()

describe('local disk store', () => {
  it('puts, heads, ranges, moves, lists and deletes', async () => {
    const s = store()
    const r = await s.put('w/a/b/c', new TextEncoder().encode('hello world'))
    expect(r).toEqual({ size: 11, sha256: sha256('hello world') })
    expect((await s.head('w/a/b/c'))?.size).toBe(11)
    expect(await read(await s.get('w/a/b/c', { start: 6, end: 10 }))).toBe('world')
    expect(Buffer.from(await s.readHead('w/a/b/c', 5)).toString()).toBe('hello')
    expect(await s.checksum('w/a/b/c')).toBe(sha256('hello world'))
    await s.move('w/a/b/c', 'w/a/b/d')
    expect(await s.head('w/a/b/c')).toBeNull()
    expect(await s.list('w/')).toEqual(['w/a/b/d'])
    await s.delete('w/a/b/d')
    expect(await s.head('w/a/b/d')).toBeNull()
  })
  it('enforces the byte cap and leaves nothing behind', async () => {
    const root = mkdtempSync(join(tmpdir(), 'stow-unit-'))
    const s = new LocalDiskStore(root)
    await expect(s.put('stg/x', new Uint8Array(100), { maxBytes: 10 })).rejects.toBeInstanceOf(ObjectTooLargeError)
    expect(await s.head('stg/x')).toBeNull()
    expect(readdirSync(join(root, 'stg')).length).toBe(0)
  })
  it('accepts web streams', async () => {
    const s = store()
    const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode('ab')); c.enqueue(new TextEncoder().encode('cd')); c.close() } })
    expect((await s.put('k/1', body)).size).toBe(4)
  })
  it('refuses keys that could escape the root', async () => {
    const s = store()
    for (const k of ['../x', 'a/../../x', '/etc/passwd', 'a//b', 'a b']) await expect(s.put(k, new Uint8Array(1))).rejects.toThrow()
  })
})

describe('content sniffing', () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])
  it('recognises common formats', () => {
    expect(sniffType(png)).toBe('image/png')
    expect(sniffType(new TextEncoder().encode('%PDF-1.7'))).toBe('application/pdf')
    expect(sniffType(new TextEncoder().encode('hello'))).toBeNull()
  })
  it('compares declared and sniffed types', () => {
    expect(typeMatches('image/png', png).ok).toBe(true)
    expect(typeMatches('image/jpeg', png)).toEqual({ ok: false, sniffed: 'image/png' })
    expect(typeMatches('text/plain', new TextEncoder().encode('just text')).ok).toBe(true)
    expect(typeMatches('image/png', new TextEncoder().encode('not an image')).ok).toBe(false)
    expect(typeMatches('application/octet-stream', png).ok).toBe(true)
  })
  it('canonicalises and matches allow-lists', () => {
    expect(canonicalType('Image/JPG; charset=x')).toBe('image/jpeg')
    expect(mimeAllowed([], 'x/y')).toBe(true)
    expect(mimeAllowed(['image/*'], 'image/png')).toBe(true)
    expect(mimeAllowed(['image/png'], 'image/jpeg')).toBe(false)
  })
})

describe('keys, metadata and tags', () => {
  it('normalises and validates keys', () => {
    expect(normalizeKey('  a/b.txt ')).toBe('a/b.txt')
    for (const bad of ['', '/a', 'a/../b', 'a//b', 'a/', './a', 'a\\b', 'a\u0000b', 'x'.repeat(1025)]) expect(() => normalizeKey(bad)).toThrow()
    expect(normalizeKey('é'.normalize('NFD'))).toBe('é'.normalize('NFC'))
  })
  it('limits metadata to 20 keys and 2 KB and lower-cases keys', () => {
    expect(validateMetadata({ Owner: 'me' })).toEqual({ owner: 'me' })
    expect(() => validateMetadata(Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, 'v'])))).toThrow()
    expect(() => validateMetadata({ a: 'x'.repeat(3000) })).toThrow()
    expect(() => validateMetadata({ 'bad key': 'v' })).toThrow()
  })
  it('validates tags', () => {
    expect(validateTags(['A', 'a', 'tmp'])).toEqual(['a', 'tmp'])
    expect(() => validateTags(Array.from({ length: 11 }, (_, i) => `t${i}`))).toThrow()
    expect(() => validateTags(['bad tag'])).toThrow()
  })
})
