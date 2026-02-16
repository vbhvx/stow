'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useId, useMemo, useState } from 'react'
import { cn } from '@/lib/utils'

export interface NavPage { href: string; title: string; group: string; headings: { text: string; id: string }[] }

function Contents({ pages, groups }: { pages: NavPage[]; groups: string[] }) {
  const pathname = usePathname()
  const [q, setQ] = useState('')
  const inputId = useId()
  const needle = q.trim().toLowerCase()

  const hits = useMemo(() => {
    if (!needle) return null
    return pages.flatMap((p) => {
      const titleHit = p.title.toLowerCase().includes(needle)
      const heads = p.headings.filter((h) => h.text.toLowerCase().includes(needle))
      if (!titleHit && !heads.length) return []
      return [{ page: p, titleHit, heads }]
    })
  }, [needle, pages])

  return (
    <div>
      <label htmlFor={inputId} className="sr-only">Search the docs</label>
      <input
        id={inputId}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search titles and headings"
        autoComplete="off"
        className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-muted"
      />
      <p aria-live="polite" className="sr-only">{hits ? `${hits.length} ${hits.length === 1 ? 'page matches' : 'pages match'}` : ''}</p>

      {hits ? (
        hits.length === 0 ? (
          <p className="mt-4 text-sm text-ink-2">Nothing matches &ldquo;{q.trim()}&rdquo;. Try a shorter word, such as &ldquo;limit&rdquo; or &ldquo;key&rdquo;.</p>
        ) : (
          <ul className="mt-4 grid gap-3">
            {hits.map(({ page, heads }) => (
              <li key={page.href}>
                <Link href={page.href} className="text-sm font-medium text-ink hover:underline">{page.title}</Link>
                <span className="ml-2 text-[13px] text-muted">{page.group}</span>
                {heads.length > 0 && (
                  <ul className="mt-1 grid gap-0.5 border-l border-line pl-3">
                    {heads.slice(0, 4).map((h) => <li key={h.id}><Link href={`${page.href}#${h.id}`} className="text-[13px] text-ink-2 hover:text-ink hover:underline">{h.text}</Link></li>)}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )
      ) : (
        <nav aria-label="Documentation" className="mt-5 grid gap-6">
          {groups.map((g) => (
            <div key={g}>
              <p className="mb-1.5 px-2 text-[13px] font-semibold text-ink">{g}</p>
              <ul className="grid gap-0.5">
                {pages.filter((p) => p.group === g).map((p) => {
                  const active = pathname === p.href
                  return (
                    <li key={p.href}>
                      <Link
                        href={p.href}
                        aria-current={active ? 'page' : undefined}
                        className={cn('block rounded-lg px-2 py-1.5 text-sm transition-colors', active ? 'bg-accent-soft font-medium text-accent' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')}
                      >{p.title}</Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </nav>
      )}
    </div>
  )
}

export function DocsNav({ pages, groups }: { pages: NavPage[]; groups: string[] }) {
  return (
    <>
      {/* Phones and tablets: a native disclosure, keyboard and screen-reader complete with no extra script. */}
      <details className="group rounded-xl border border-line bg-surface lg:hidden">
        <summary className="flex h-11 cursor-pointer list-none items-center justify-between px-4 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
          Documentation menu
          <svg aria-hidden viewBox="0 0 24 24" className="size-4 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
        </summary>
        <div className="border-t border-line p-4"><Contents pages={pages} groups={groups} /></div>
      </details>
      <div className="hidden lg:sticky lg:top-24 lg:block lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:pb-8 lg:pr-2"><Contents pages={pages} groups={groups} /></div>
    </>
  )
}
