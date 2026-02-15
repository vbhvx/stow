'use client'
import { Button } from '@/components/ui/button'
import { ConfirmDestructive } from '@/components/ui/confirm'
import { useToast } from '@/components/ui/toast'
import { sendReauthCodeAction } from '@/app/actions/reauth'
import { deactivateAction, requestDeletionAction } from './actions'

const label = (hasPassword: boolean) => (hasPassword ? 'Confirm with your password' : 'Enter the code we emailed you')

/** Accounts that signed up with Google or GitHub have no password, so they confirm with an emailed code. */
function CodeSender({ hasPassword }: { hasPassword: boolean }) {
  const { toast } = useToast()
  if (hasPassword) return null
  return <Button type="button" variant="ghost" size="sm" onClick={async () => { const r = await sendReauthCodeAction(); toast(r?.ok ? 'Code sent. Check your email or the dev inbox.' : r?.error ?? 'Could not send a code', r?.ok ? 'ok' : 'error') }}>Email me a code first</Button>
}

export function DeactivateButton({ hasPassword }: { hasPassword: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ConfirmDestructive trigger={<Button type="button" variant="secondary">Deactivate account</Button>} title="Deactivate your account?"
        description="You are signed out everywhere. Workspaces you solely own are paused: API keys and signed links stop working, and nothing is deleted. When you log in again you are offered to reactivate, and everything resumes."
        passwordLabel={label(hasPassword)} submitLabel="Deactivate account" action={deactivateAction} />
      <CodeSender hasPassword={hasPassword} />
    </div>
  )
}

export function DeleteButton({ hasPassword }: { hasPassword: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ConfirmDestructive trigger={<Button type="button" variant="danger">Delete my account</Button>} title="Delete your account permanently?"
        description="This removes your account and every workspace where you are the only member, with its buckets, objects, signed links and API keys, including the stored bytes. It cannot be undone."
        passwordLabel={label(hasPassword)} submitLabel="Delete permanently" action={requestDeletionAction} />
      <CodeSender hasPassword={hasPassword} />
    </div>
  )
}
