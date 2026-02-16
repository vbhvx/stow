'use client'
import Link from 'next/link'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast'
import { resendVerificationAction } from '@/app/actions/verify'

/** Shown while the email is unverified. It never blocks the page; only actions that need a verified address refuse. */
export function VerifyBanner({ email, showDevInbox }: { email: string; showDevInbox: boolean }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-warn-soft px-4 py-2.5 text-sm sm:px-6">
      <p className="text-ink"><span className="font-semibold">Verify your email.</span> We sent a link to {email}. You need it to create API keys and signed links.</p>
      <div className="flex items-center gap-2">
        {showDevInbox && <Link href="/dev/mail" className="text-[13px] underline">Open dev inbox</Link>}
        <Button size="sm" variant="secondary" loading={busy} onClick={async () => {
          setBusy(true)
          const r = await resendVerificationAction().catch(() => null)
          setBusy(false)
          toast(r?.ok ? r.message ?? 'Sent.' : r?.error ?? 'Could not send the email.', r?.ok ? 'ok' : 'error')
        }}>Resend email</Button>
      </div>
    </div>
  )
}
