'use client'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as D from '@radix-ui/react-dialog'
import { cn } from '@/lib/utils'

export interface PaletteItem { id: string; label: string; hint?: string; href: string; group: string }
interface ObjHit { id: string; key: string; bucket: string; state: string }

/** Cmd/Ctrl+K: jump to a page, or search objects by name or metadata. Fully keyboard operable. */
export function CommandPalette({ items }: { items: PaletteItem[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o) }
    }
    const onOpen = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener('stow:palette', onOpen)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('stow:palette', onOpen) }
  }, [])

  const [hits, setHits] = useState<ObjHit[]>([])
  useEffect(() => {
    const t = q.trim()
    if (t.length < 2) { setHits([]); return }
    const ctl = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const r = await fetch(`/api/v1/search?q=${encodeURIComponent(t)}`, { signal: ctl.signal })
        if (r.ok) setHits(((await r.json()) as { data: ObjHit[] }).data)
      } catch { /* aborted or offline: keep page results only */ }
    }, 180)
    return () => { clearTimeout(timer); ctl.abort() }
  }, [q])

  const results = useMemo(() => {
    const t = q.trim().toLowerCase()
    const pages = (t ? items.filter((i) => `${i.label} ${i.hint ?? ''} ${i.group}`.toLowerCase().includes(t)) : items).slice(0, 14)
    const objects: PaletteItem[] = hits.map((h) => ({ id: `obj-${h.id}`, label: h.key, hint: `${h.bucket} (${h.state})`, group: 'Objects', href: `/app/storage/${h.bucket}?obj=${h.id}` }))
    return [...objects, ...pages]
  }, [q, items, hits])

  useEffect(() => { setActive(0) }, [q, open])
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }) }, [active])

  const go = (i?: PaletteItem) => { if (!i) return; setOpen(false); setQ(''); router.push(i.href) }

  return (
    <D.Root open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQ('') }}>
      <D.Portal>
        <D.Overlay className="dlg-overlay fixed inset-0 z-50 bg-[color-mix(in_srgb,var(--ink)_45%,transparent)]" />
        <D.Content className="rise fixed left-1/2 top-[14vh] z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-surface shadow-lift">
          <D.Title className="sr-only">Command palette</D.Title>
          <D.Description className="sr-only">Type to search objects and pages. Use arrow keys and Enter.</D.Description>
          <input autoFocus role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={results[active] ? `pal-${results[active]!.id}` : undefined}
            value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search objects, or jump to a page"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
              else if (e.key === 'Enter') { e.preventDefault(); go(results[active]) }
            }}
            className="h-14 w-full border-b border-line bg-transparent px-5 text-base text-ink placeholder:text-muted focus:outline-none" />
          <ul ref={listRef} id="palette-list" role="listbox" aria-label="Results" className="max-h-80 overflow-y-auto p-2">
            {results.length === 0 && <li className="px-3 py-6 text-sm text-muted">Nothing matches &ldquo;{q}&rdquo;.</li>}
            {results.map((i, idx) => (
              <li key={i.id} id={`pal-${i.id}`} role="option" aria-selected={idx === active} onMouseEnter={() => setActive(idx)} onClick={() => go(i)}
                className={cn('flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm', idx === active ? 'bg-accent-soft text-ink' : 'text-ink-2')}>
                <span className="truncate font-medium text-ink">{i.label}</span>
                <span className="shrink-0 text-xs text-muted">{i.hint ?? i.group}</span>
              </li>
            ))}
          </ul>
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}

export const openPalette = () => window.dispatchEvent(new Event('stow:palette'))
