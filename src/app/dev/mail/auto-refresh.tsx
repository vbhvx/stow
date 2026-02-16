'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

/** Re-reads the inbox every 4 seconds while the tab is visible, so a verification mail appears without a reload. */
export function AutoRefresh() {
  const router = useRouter()
  const [on, setOn] = useState(true)
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh() }, 4000)
    return () => clearInterval(t)
  }, [on, router])
  return (
    <label className="flex items-center gap-2 text-sm text-ink-2">
      <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="size-4 accent-[var(--accent)]" />
      Refresh every 4 seconds
    </label>
  )
}
