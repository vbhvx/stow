'use client'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/marketing/panels'
import { formatBytes } from '@/modules/plans'

type Stage = 'idle' | 'hashing' | 'uploading' | 'verifying' | 'available'
const TTLS = [[10, '10 seconds'], [60, '1 minute'], [3600, '1 hour'], [86_400, '1 day'], [604_800, '7 days']] as const

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')

/**
 * A working miniature of the real flow, entirely in your browser: nothing is sent anywhere. It hashes the file you pick,
 * walks the same states, and makes a "link" that really counts down and stops.
 */
export function UploadShareDemo() {
  const [file, setFile] = useState<{ name: string; size: number; type: string } | null>(null)
  const [sha, setSha] = useState('')
  const [stage, setStage] = useState<Stage>('idle')
  const [progress, setProgress] = useState(0)
  const [ttl, setTtl] = useState<number>(60)
  const [link, setLink] = useState<{ token: string; expires: number } | null>(null)
  const [now, setNow] = useState(Date.now())
  const [opened, setOpened] = useState<string[]>([])
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t) }, [])
  useEffect(() => () => { if (timer.current) clearInterval(timer.current) }, [])

  async function pick(f: File | undefined) {
    if (!f) return
    setLink(null); setOpened([]); setProgress(0)
    setFile({ name: f.name, size: f.size, type: f.type || 'application/octet-stream' })
    setStage('hashing')
    const digest = f.size <= 50 * 1024 * 1024 ? hex(await crypto.subtle.digest('SHA-256', await f.arrayBuffer())) : 'skipped (larger than 50 MB)'
    setSha(digest)
    setStage('uploading')
    let p = 0
    timer.current = setInterval(() => {
      p += 0.12 + Math.random() * 0.1
      if (p >= 1) { clearInterval(timer.current!); setProgress(1); setStage('verifying'); setTimeout(() => setStage('available'), 900) } else setProgress(p)
    }, 140)
  }

  const left = link ? Math.max(0, Math.ceil((link.expires - now) / 1000)) : 0
  const live = !!link && left > 0
  const fmt = (s: number) => (s >= 86_400 ? `${Math.floor(s / 86_400)}d ${Math.floor((s % 86_400) / 3600)}h` : s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`)

  return (
    <div className="grid gap-6 rounded-xl border border-line-strong bg-surface p-5 sm:p-6">
      <div>
        <label className="grid gap-2 text-sm font-medium text-ink">1. Pick any file from your device
          <input type="file" onChange={(e) => void pick(e.target.files?.[0])} className="block w-full cursor-pointer rounded-lg border border-line-strong bg-bg p-2 text-sm font-normal file:mr-3 file:rounded-md file:border-0 file:bg-accent file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-accent-ink" />
        </label>
        <p className="mt-1.5 text-[13px] text-muted">It never leaves this page.</p>
      </div>
      {file && (
        <div className="grid gap-2 rounded-lg bg-surface-2/60 p-4 text-sm" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="break-all font-medium text-ink">demo-bucket / {file.name}</span>{stage === 'available' ? <Chip state="available" /> : stage === 'verifying' ? <Chip state="verifying" /> : <span className="text-ink-2 capitalize">{stage}</span>}</div>
          <div role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} className="h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
          <p className="tnum text-[13px] text-muted">{formatBytes(file.size)}, {file.type}. SHA-256 {sha ? <span className="break-all font-mono">{sha.slice(0, 24)}{sha.length > 24 ? '…' : ''}</span> : 'computing…'}</p>
        </div>
      )}
      {stage === 'available' && (
        <div className="grid gap-4">
          <div className="grid max-w-xs gap-1.5 text-sm font-medium text-ink"><label htmlFor="demo-ttl">2. Make a signed link that lasts</label>
            <select id="demo-ttl" value={ttl} onChange={(e) => setTtl(Number(e.target.value))} className="h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm font-normal">{TTLS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          <div><Button onClick={() => setLink({ token: `lnk_demo.${Math.random().toString(36).slice(2, 10)}`, expires: Date.now() + ttl * 1000 })}>Create link</Button></div>
          {link && (
            <div className="grid gap-3 rounded-lg border border-line p-4 text-sm">
              <p className="break-all font-mono text-xs text-ink">https://stow.example/s/{link.token}</p>
              <p className="tnum" role="status">{live ? <>Valid for <span className="font-semibold text-ink">{fmt(left)}</span> more.</> : <span className="font-semibold text-deny">Expired. This link no longer opens.</span>}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => setOpened((o) => [`${new Date().toLocaleTimeString()}: ${live ? 'opened, 1 download' : 'refused, link expired (410)'}`, ...o])}>Open as a recipient</Button>
                <Button variant="ghost" size="sm" onClick={() => setLink((l) => (l ? { ...l, expires: Date.now() } : l))}>Revoke</Button>
              </div>
              {opened.length > 0 && <ul className="grid gap-1 text-[13px] text-ink-2"><li className="font-medium text-ink">Access log</li>{opened.map((o, i) => <li key={i}>{o}</li>)}</ul>}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
