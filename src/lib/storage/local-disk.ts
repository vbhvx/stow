import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, open, readdir, rename, rm, stat } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { ObjectTooLargeError, type HeadResult, type ObjectStore, type PutResult } from './types'

const SAFE_KEY = /^[A-Za-z0-9_\-./]+$/

/** Disk-backed object store. Keys are validated so a key can never escape the root directory. */
export class LocalDiskStore implements ObjectStore {
  readonly name = 'local-disk'
  private readonly root: string
  constructor(root: string) { this.root = resolve(root) }

  private path(key: string): string {
    if (!SAFE_KEY.test(key) || key.split('/').some((s) => s === '..' || s === '' || s === '.')) throw new Error('invalid storage key')
    const p = resolve(this.root, key)
    if (!p.startsWith(this.root + sep)) throw new Error('invalid storage key')
    return p
  }

  async put(key: string, body: Parameters<ObjectStore['put']>[1], opts: { maxBytes?: number } = {}): Promise<PutResult> {
    const dest = this.path(key)
    await mkdir(dirname(dest), { recursive: true })
    const tmp = `${dest}.part-${process.pid}-${Math.random().toString(36).slice(2, 8)}`
    const hash = createHash('sha256')
    let size = 0
    const max = opts.maxBytes ?? Number.POSITIVE_INFINITY
    const counter = new Writable({
      write(chunk: Buffer, _enc, cb) {
        size += chunk.length
        if (size > max) return cb(new ObjectTooLargeError(max))
        hash.update(chunk)
        out.write(chunk, (err) => cb(err ?? undefined))
      },
      final(cb) { out.end(() => cb()) },
    })
    const out = createWriteStream(tmp)
    try {
      const src = body instanceof Uint8Array ? Readable.from([Buffer.from(body)]) : 'getReader' in body ? Readable.fromWeb(body as any) : Readable.from(body as AsyncIterable<Uint8Array>)
      await pipeline(src, counter)
      await rename(tmp, dest)
      return { size, sha256: hash.digest('hex') }
    } catch (e) {
      out.destroy()
      await rm(tmp, { force: true })
      throw e
    }
  }

  async get(key: string, range?: { start: number; end: number }): Promise<ReadableStream<Uint8Array>> {
    const p = this.path(key)
    await stat(p)
    return Readable.toWeb(createReadStream(p, range ? { start: range.start, end: range.end } : undefined)) as ReadableStream<Uint8Array>
  }

  async readHead(key: string, n: number): Promise<Uint8Array> {
    const fh = await open(this.path(key), 'r')
    try {
      const buf = Buffer.alloc(n)
      const { bytesRead } = await fh.read(buf, 0, n, 0)
      return buf.subarray(0, bytesRead)
    } finally { await fh.close() }
  }

  async head(key: string): Promise<HeadResult | null> {
    try {
      const s = await stat(this.path(key))
      return { size: s.size, modifiedAt: s.mtime }
    } catch (e: any) {
      if (e?.code === 'ENOENT') return null
      throw e
    }
  }

  async move(from: string, to: string) {
    const dest = this.path(to)
    await mkdir(dirname(dest), { recursive: true })
    await rename(this.path(from), dest)
  }

  async delete(key: string) { await rm(this.path(key), { force: true }) }

  async list(prefix: string): Promise<string[]> {
    const base = this.path(prefix.replace(/\/$/, '') || 'x').replace(/x$/, '')
    const out: string[] = []
    const walk = async (dir: string) => {
      let entries
      try { entries = await readdir(dir, { withFileTypes: true }) } catch { return }
      for (const e of entries) {
        const full = resolve(dir, e.name)
        if (e.isDirectory()) await walk(full)
        else if (!e.name.includes('.part-')) out.push(full.slice(this.root.length + 1).split(sep).join('/'))
      }
    }
    await walk(base.endsWith(sep) ? base.slice(0, -1) : base)
    return out.filter((k) => k.startsWith(prefix))
  }

  async checksum(key: string): Promise<string> {
    const h = createHash('sha256')
    await pipeline(createReadStream(this.path(key)), h)
    return h.digest('hex')
  }
}
