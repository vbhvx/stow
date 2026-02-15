'use client'
import Link from 'next/link'
import { useRef, useState, type KeyboardEvent } from 'react'
import { Badge, StatusBadge } from '@/components/ui/badge'
import { ConfirmAction } from '@/components/ui/confirm'
import { Button } from '@/components/ui/button'
import { Table, Td, Th, THead, Tr } from '@/components/ui/table'
import { formatBytes } from '@/modules/plans'
import { timeAgo } from '@/lib/utils'
import { deleteObjectsAction } from '../actions'

export interface FolderView { name: string; href: string; objectCount: number; totalBytes: number }
export interface ObjectView { id: string; name: string; key: string; state: string; sizeBytes: number; contentType: string; createdAt: string; expiresAt: string | null; href: string; cold: boolean; selected: boolean }

/**
 * Folders first, then objects. Rows are real links, so Enter opens and Tab works; arrow keys move between rows,
 * Space toggles the checkbox, and nothing is communicated by colour alone (state chips carry text).
 */
export function ObjectTable({ folders, objects, canDelete }: { folders: FolderView[]; objects: ObjectView[]; canDelete: boolean }) {
  const [sel, setSel] = useState<Set<string>>(new Set())
  const body = useRef<HTMLTableSectionElement>(null)
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const links = [...(body.current?.querySelectorAll<HTMLElement>('[data-rowlink]') ?? [])]
    const i = links.indexOf(document.activeElement as HTMLElement)
    if (i < 0) return
    e.preventDefault()
    links[Math.min(Math.max(i + (e.key === 'ArrowDown' ? 1 : -1), 0), links.length - 1)]?.focus()
  }
  return (
    <div>
      {canDelete && sel.size > 0 && (
        <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-4 py-2.5 text-sm">
          <span>{sel.size} selected</span>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>Clear</Button>
            <ConfirmAction trigger={<Button size="sm" variant="danger">Delete {sel.size}</Button>} title={`Delete ${sel.size} object${sel.size === 1 ? '' : 's'}?`}
              description="They become unreadable at once and their signed links stop. You can restore them for 7 days." submitLabel="Delete" action={deleteObjectsAction} hidden={{ ids: [...sel].join(',') }} />
          </div>
        </div>
      )}
      <Table aria-label="Objects">
        <THead><tr>{canDelete && <Th className="w-10"><span className="sr-only">Select</span></Th>}<Th>Name</Th><Th>State</Th><Th>Size</Th><Th>Type</Th><Th>Created</Th><Th>Expires</Th></tr></THead>
        <tbody ref={body} onKeyDown={onKey} className="divide-y divide-line max-sm:block">
            {folders.map((f) => (
              <Tr key={f.name}>
                {canDelete && <Td />}
                <Td label="Name"><Link data-rowlink href={f.href} className="font-medium text-ink underline-offset-2 hover:underline"><span aria-hidden className="mr-2 text-muted">&#9656;</span>{f.name}/</Link></Td>
                <Td label="State"><span className="text-[13px] text-muted">Folder</span></Td>
                <Td label="Size" className="tnum">{formatBytes(f.totalBytes)}</Td>
                <Td label="Type" className="text-muted">{f.objectCount} object{f.objectCount === 1 ? '' : 's'}</Td>
                <Td label="Created" /><Td label="Expires" />
              </Tr>
            ))}
            {objects.map((o) => (
              <Tr key={o.id} className={o.selected ? 'bg-accent-soft/50' : undefined}>
                {canDelete && <Td><input type="checkbox" aria-label={`Select ${o.name}`} checked={sel.has(o.id)} onChange={() => toggle(o.id)} className="size-4 accent-[var(--accent)]" /></Td>}
                <Td label="Name"><Link data-rowlink href={o.href} aria-current={o.selected ? 'true' : undefined} className="break-all font-medium text-ink underline-offset-2 hover:underline">{o.name}</Link>{o.cold && <Badge className="ml-2">Cold</Badge>}</Td>
                <Td label="State"><StatusBadge status={o.state} /></Td>
                <Td label="Size" className="tnum">{o.state === 'available' ? formatBytes(o.sizeBytes) : 'Pending'}</Td>
                <Td label="Type" className="max-w-40 truncate text-ink-2" title={o.contentType}>{o.contentType}</Td>
                <Td label="Created" className="tnum text-ink-2">{timeAgo(o.createdAt)}</Td>
                <Td label="Expires" className="tnum text-ink-2">{o.expiresAt ? timeAgo(o.expiresAt) : 'Never'}</Td>
              </Tr>
            ))}
        </tbody>
      </Table>
    </div>
  )
}
