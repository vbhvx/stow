import Link from 'next/link'
import { cn } from '@/lib/utils'

/** Link-based tab nav for settings sections (each tab is a real URL). */
export function TabNav({ items, current }: { items: { href: string; label: string; key: string }[]; current: string }) {
  return (
    <nav aria-label="Section" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {items.map((i) => (
        <Link key={i.key} href={i.href} aria-current={i.key === current ? 'page' : undefined}
          className={cn('-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm transition-colors', i.key === current ? 'border-accent font-medium text-ink' : 'border-transparent text-ink-2 hover:text-ink')}>
          {i.label}
        </Link>
      ))}
    </nav>
  )
}
