import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** Product UI used on public pages. These are drawings of the real console with sample data, labelled as samples. */
export function Window({ title, children, className, sample = true }: { title: string; children: ReactNode; className?: string; sample?: boolean }) {
  return (
    <figure className={cn('overflow-hidden rounded-xl border border-line-strong bg-surface shadow-lift', className)}>
      <figcaption className="flex items-center justify-between border-b border-line bg-surface-2/60 px-4 py-2.5 text-[13px] text-ink-2"><span className="font-mono">{title}</span>{sample && <span className="text-muted">sample data</span>}</figcaption>
      {children}
    </figure>
  )
}

const CHIP = { available: 'bg-ok-soft text-ok', verifying: 'bg-warn-soft text-warn', pending: 'bg-warn-soft text-warn', rejected: 'bg-deny-soft text-deny' } as const

export function Chip({ state }: { state: keyof typeof CHIP }) {
  return <span className={cn('inline-flex rounded-md px-2 py-0.5 text-xs font-medium', CHIP[state])}>{state[0]!.toUpperCase() + state.slice(1)}</span>
}

export function ObjectRows({ rows }: { rows: { name: string; state: keyof typeof CHIP; size: string; when: string }[] }) {
  return (
    <table className="w-full text-left text-sm">
      <thead className="border-b border-line text-[13px] text-muted"><tr><th className="px-4 py-2 font-medium">Name</th><th className="px-4 py-2 font-medium">State</th><th className="hidden px-4 py-2 font-medium sm:table-cell">Size</th><th className="hidden px-4 py-2 font-medium sm:table-cell">Created</th></tr></thead>
      <tbody className="divide-y divide-line">{rows.map((r) => <tr key={r.name}><td className="break-all px-4 py-2.5 font-medium text-ink">{r.name}</td><td className="px-4 py-2.5"><Chip state={r.state} /></td><td className="tnum hidden px-4 py-2.5 text-ink-2 sm:table-cell">{r.size}</td><td className="hidden px-4 py-2.5 text-ink-2 sm:table-cell">{r.when}</td></tr>)}</tbody>
    </table>
  )
}
