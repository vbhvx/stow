'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

export interface NavGroupView { label: string; items: { key: string; label: string; href: string }[] }

export function SidebarNav({ groups, onNavigate }: { groups: NavGroupView[]; onNavigate?: () => void }) {
  const path = usePathname()
  return (
    <nav aria-label="Workspace" className="grid gap-5">
      {groups.map((g) => (
        <div key={g.label}>
          <p className="px-3 pb-1.5 text-xs font-medium text-muted">{g.label}</p>
          <ul className="grid gap-0.5">
            {g.items.map((i) => {
              const active = i.href === '/app' ? path === '/app' : path === i.href || path.startsWith(i.href.replace(/\/profile$/, '') + '/')
              return (
                <li key={i.key}>
                  <Link href={i.href} onClick={onNavigate} aria-current={active ? 'page' : undefined}
                    className={cn('flex h-9 items-center rounded-lg px-3 text-sm transition-colors', active ? 'bg-accent-soft font-medium text-accent' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')}>
                    {i.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}
