'use client'
import { useRouter } from 'next/navigation'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { cn, formatNumber } from '@/lib/utils'
import { formatBytes } from '@/modules/plans'

export type UploadState = 'queued' | 'hashing' | 'uploading' | 'verifying' | 'available' | 'failed'
export interface UploadItem { id: string; name: string; key: string; bucket: string; size: number; state: UploadState; progress: number; error?: string; objectId?: string }

interface Api {
  items: UploadItem[]
  enqueue: (files: File[], target: { bucket: string; prefix?: string }) => void
  retry: (id: string) => void
  dismiss: (id: string) => void
  clearDone: () => void
  maxBytes: number
}

const Ctx = createContext<Api | null>(null)
export const useUploads = () => {
  const c = useContext(Ctx)
  if (!c) throw new Error('useUploads outside UploadProvider')
  return c
}

const CONCURRENCY = 3
const HASH_LIMIT = 256 * 1024 * 1024
let seq = 0

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')

async function problem(r: Response) {
  try { const p = await r.json(); return String(p.detail ?? p.title ?? `HTTP ${r.status}`) } catch { return `HTTP ${r.status}` }
}

/**
 * The upload queue lives above every page, so navigating never cancels a transfer. Each file goes through the states
 * queued, hashing (SHA-256 in the browser), uploading (with progress), verifying (server-side size, checksum and type checks) and available.
 */
export function UploadProvider({ maxBytes, children }: { maxBytes: number; children: ReactNode }) {
  const router = useRouter()
  const [items, setItems] = useState<UploadItem[]>([])
  const files = useRef(new Map<string, File>())
  const running = useRef(new Set<string>())
  const patch = useCallback((id: string, p: Partial<UploadItem>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x))), [])

  const run = useCallback(async (item: UploadItem) => {
    const file = files.current.get(item.id)!
    try {
      let sha256: string | undefined
      if (file.size <= HASH_LIMIT) { patch(item.id, { state: 'hashing' }); sha256 = hex(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())) }
      const start = await fetch(`/api/v1/buckets/${encodeURIComponent(item.bucket)}/uploads`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: item.key, size: file.size, content_type: file.type || 'application/octet-stream', ...(sha256 ? { sha256 } : {}) }),
      })
      if (!start.ok) throw new Error(await problem(start))
      const t = (await start.json()) as { upload_id: string; object_id: string; upload_url: string }
      patch(item.id, { state: 'uploading', progress: 0, objectId: t.object_id })
      await new Promise<void>((resolve, reject) => {
        const x = new XMLHttpRequest()
        x.open('PUT', t.upload_url)
        x.upload.onprogress = (e) => { if (e.lengthComputable) patch(item.id, { progress: e.loaded / e.total }) }
        x.onerror = () => reject(new Error('The connection dropped during the upload.'))
        x.onload = () => {
          if (x.status >= 200 && x.status < 300) return resolve()
          try { const p = JSON.parse(x.responseText); reject(new Error(p.detail ?? p.title ?? `HTTP ${x.status}`)) } catch { reject(new Error(`HTTP ${x.status}`)) }
        }
        x.send(file)
      })
      const done = await fetch(`/api/v1/uploads/${t.upload_id}/complete`, { method: 'POST' })
      if (!done.ok) throw new Error(await problem(done))
      patch(item.id, { state: 'verifying', progress: 1 })
      for (let i = 0; i < 120; i++) {
        await new Promise((r) => setTimeout(r, i < 5 ? 400 : 1200))
        const o = await fetch(`/api/v1/objects/${t.object_id}`)
        if (!o.ok) continue
        const j = (await o.json()) as { state: string; reject_reason?: string }
        if (j.state === 'available') { patch(item.id, { state: 'available' }); router.refresh(); return }
        if (j.state === 'rejected') throw new Error(`Rejected: ${j.reject_reason?.replace(/_/g, ' ') ?? 'failed the checks'}.`)
      }
      throw new Error('Verification is taking longer than expected. Check the explorer in a minute.')
    } catch (e) {
      patch(item.id, { state: 'failed', error: e instanceof Error ? e.message : 'Upload failed.' })
    } finally { running.current.delete(item.id) }
  }, [patch, router])

  useEffect(() => {
    for (const it of items) {
      if (it.state === 'queued' && !running.current.has(it.id) && running.current.size < CONCURRENCY) { running.current.add(it.id); void run(it) }
    }
  }, [items, run])

  const enqueue = useCallback((list: File[], target: { bucket: string; prefix?: string }) => {
    const next: UploadItem[] = list.map((f) => {
      const id = `up${++seq}`
      files.current.set(id, f)
      const prefix = target.prefix ?? ''
      const tooBig = f.size > maxBytes
      return { id, name: f.name, key: `${prefix}${f.name}`, bucket: target.bucket, size: f.size, state: tooBig ? 'failed' : 'queued', progress: 0, error: tooBig ? `Larger than your plan's ${formatBytes(maxBytes)} limit per object.` : undefined }
    })
    setItems((xs) => [...xs, ...next])
  }, [maxBytes])

  const retry = useCallback((id: string) => patch(id, { state: 'queued', progress: 0, error: undefined }), [patch])
  const dismiss = useCallback((id: string) => { files.current.delete(id); setItems((xs) => xs.filter((x) => x.id !== id)) }, [])
  const clearDone = useCallback(() => setItems((xs) => xs.filter((x) => x.state !== 'available')), [])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (items.some((i) => ['hashing', 'uploading'].includes(i.state))) { e.preventDefault() } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [items])

  const api = useMemo<Api>(() => ({ items, enqueue, retry, dismiss, clearDone, maxBytes }), [items, enqueue, retry, dismiss, clearDone, maxBytes])
  return <Ctx.Provider value={api}>{children}<UploadTray /></Ctx.Provider>
}

const LABEL: Record<UploadState, string> = { queued: 'Queued', hashing: 'Hashing', uploading: 'Uploading', verifying: 'Verifying', available: 'Available', failed: 'Failed' }

/** Bottom-right tray. Collapsed to a one-line summary; a polite live region announces completion and failure. */
function UploadTray() {
  const { items, retry, dismiss, clearDone } = useUploads()
  const [open, setOpen] = useState(true)
  const [announce, setAnnounce] = useState('')
  const seen = useRef(new Map<string, UploadState>())
  useEffect(() => {
    for (const i of items) {
      const prev = seen.current.get(i.id)
      if (prev !== i.state && (i.state === 'available' || i.state === 'failed')) setAnnounce(`${i.name}: ${i.state === 'available' ? 'available' : 'failed. ' + (i.error ?? '')}`)
      seen.current.set(i.id, i.state)
    }
  }, [items])
  if (!items.length) return <div role="status" aria-live="polite" className="sr-only">{announce}</div>
  const active = items.filter((i) => !['available', 'failed'].includes(i.state)).length
  const failed = items.filter((i) => i.state === 'failed').length
  return (
    <section aria-label="Uploads" className="fixed bottom-3 right-3 z-40 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-line-strong bg-surface shadow-lift">
      <div role="status" aria-live="polite" className="sr-only">{announce}</div>
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-w-0 items-center gap-2 text-left text-sm font-medium text-ink">
          <span className="truncate">{active > 0 ? `Uploading ${formatNumber(active)} file${active === 1 ? '' : 's'}` : failed > 0 ? `${failed} failed` : 'Uploads complete'}</span>
          <span aria-hidden className="text-muted">{open ? '−' : '+'}</span>
        </button>
        <button type="button" onClick={clearDone} className="text-[13px] text-ink-2 underline underline-offset-2 hover:text-ink">Clear finished</button>
      </div>
      {open && (
        <ul className="max-h-72 divide-y divide-line overflow-y-auto">
          {items.map((i) => (
            <li key={i.id} className="grid gap-1.5 px-3 py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm text-ink" title={`${i.bucket}/${i.key}`}>{i.name}</span>
                <span className={cn('shrink-0 text-xs font-medium', i.state === 'failed' ? 'text-deny' : i.state === 'available' ? 'text-ok' : 'text-ink-2')}>{LABEL[i.state]}</span>
              </div>
              <div className="flex items-center gap-2 text-[13px] text-muted">
                <span className="tnum">{formatBytes(i.size)}</span>
                <span className="truncate">to {i.bucket}</span>
              </div>
              {(i.state === 'uploading' || i.state === 'hashing' || i.state === 'verifying') && (
                <div role="progressbar" aria-label={`${i.name} ${LABEL[i.state].toLowerCase()}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(i.progress * 100)} className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div className={cn('h-full rounded-full bg-accent transition-[width]', i.state !== 'uploading' && 'animate-pulse')} style={{ width: `${i.state === 'uploading' ? Math.round(i.progress * 100) : 100}%` }} />
                </div>
              )}
              {i.state === 'failed' && (
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[13px] text-deny">{i.error}</p>
                  <div className="flex shrink-0 gap-2 text-[13px]">
                    {!i.error?.startsWith('Larger') && <button type="button" onClick={() => retry(i.id)} className="underline underline-offset-2">Retry</button>}
                    <button type="button" onClick={() => dismiss(i.id)} className="underline underline-offset-2">Dismiss</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Drop target plus a real file button: drag and drop is never the only way in. */
export function UploadDropzone({ bucket, prefix, compact }: { bucket: string; prefix?: string; compact?: boolean }) {
  const { enqueue, maxBytes } = useUploads()
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = [...e.dataTransfer.files]; if (f.length) enqueue(f, { bucket, prefix }) }}
      className={cn('flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-5 text-sm transition-colors', compact ? 'py-3' : 'py-8', over ? 'border-accent bg-accent-soft' : 'border-line-strong bg-surface-2/50')}>
      <div>
        <p className="font-medium text-ink">Drop files here</p>
        <p className="text-ink-2">Up to {formatBytes(maxBytes)} each. Size, checksum and content type are checked before a file becomes available.</p>
      </div>
      <div>
        <input ref={input} type="file" multiple className="sr-only" aria-label={`Choose files to upload to ${bucket}`} onChange={(e) => { const f = [...(e.target.files ?? [])]; if (f.length) enqueue(f, { bucket, prefix }); e.target.value = '' }} />
        <button type="button" onClick={() => input.current?.click()} className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink hover:opacity-90">Choose files</button>
      </div>
    </div>
  )
}
