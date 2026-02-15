'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast'
import { linkUrlAction } from '../actions'

/** Re-copies an active link's address. The address is rebuilt on the server for its maker or an admin. */
export function LinkCopy({ id }: { id: string }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  return (
    <Button size="sm" variant="secondary" loading={busy} onClick={async () => {
      setBusy(true)
      const r = await linkUrlAction(id)
      setBusy(false)
      const url = (r?.data as { url?: string } | undefined)?.url
      if (r?.ok && url) { try { await navigator.clipboard.writeText(url); toast('Link copied.') } catch { toast(url) } } else toast(r?.error ?? 'Could not copy the link.', 'error')
    }}>Copy</Button>
  )
}
