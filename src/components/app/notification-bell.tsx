'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

/**
 * Unread count with a quiet 20 s refresh. Alerts come from the server (the page is always the source of truth); new ones are
 * announced to screen readers. There is no push channel in this build.
 */
export function NotificationBell({ initial }: { initial: number }) {
  const router = useRouter()
  const [announce, setAnnounce] = useState('')
  const last = useRef(initial)

  useEffect(() => {
    if (initial > last.current) setAnnounce(`${initial - last.current} new notification${initial - last.current === 1 ? '' : 's'}`)
    last.current = initial
  }, [initial])

  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh() }, 20_000)
    return () => clearInterval(t)
  }, [router])

  return (
    <Link href="/app/notifications" className="relative grid size-10 place-items-center rounded-lg text-ink-2 hover:bg-surface-2 hover:text-ink" aria-label={initial ? `Notifications, ${initial} unread` : 'Notifications'}>
      <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6" /><path d="M10 19a2 2 0 0 0 4 0" /></svg>
      {initial > 0 && <span aria-hidden className="tnum absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-semibold leading-4 text-accent-ink">{initial > 9 ? '9+' : initial}</span>}
      <span role="status" aria-live="polite" className="sr-only">{announce}</span>
    </Link>
  )
}
