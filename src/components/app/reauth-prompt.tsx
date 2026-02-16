'use client'
import { useRouter } from 'next/navigation'
import { ActionForm, FormMessage, SubmitButton, TextField } from '@/components/ui/form'
import { Button } from '@/components/ui/button'
import { reauthAction, sendReauthCodeAction } from '@/app/actions/reauth'
import { useToast } from '@/components/ui/toast'

/**
 * Shown in place of a sensitive form when the session has not been re-confirmed in the last 10 minutes
 * (create API key, delete account, ...). On success the page refreshes and the real form appears.
 */
export function ReauthPrompt({ hasPassword, reason }: { hasPassword: boolean; reason: string }) {
  const router = useRouter()
  const { toast } = useToast()
  return (
    <div className="max-w-md rounded-xl border border-line bg-surface-2/60 p-5">
      <p className="text-sm font-semibold text-ink">Confirm it is you</p>
      <p className="mt-1 text-sm text-ink-2">{reason}</p>
      <ActionForm action={reauthAction} className="mt-4 grid gap-3" onSuccess={() => router.refresh()}>
        <TextField name="credential" label={hasPassword ? 'Password' : 'Emailed code'} type={hasPassword ? 'password' : 'text'} autoComplete={hasPassword ? 'current-password' : 'one-time-code'} inputMode={hasPassword ? undefined : 'numeric'} required />
        <FormMessage />
        <div className="flex flex-wrap gap-2">
          <SubmitButton>Confirm</SubmitButton>
          {!hasPassword && <Button type="button" variant="secondary" onClick={async () => { const r = await sendReauthCodeAction(); toast(r?.ok ? 'Code sent. Check the dev inbox or your email.' : r?.error ?? 'Could not send a code', r?.ok ? 'ok' : 'error') }}>Email me a code</Button>}
        </div>
      </ActionForm>
    </div>
  )
}
