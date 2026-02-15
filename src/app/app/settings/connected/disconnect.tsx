'use client'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm'
import { disconnectAction } from './actions'

export function DisconnectButton({ provider, label, onlyMethod }: { provider: 'google' | 'github'; label: string; onlyMethod: boolean }) {
  return (
    <ConfirmAction trigger={<Button type="button" variant="secondary" size="sm" aria-label={`Disconnect ${label}`}>Disconnect</Button>}
      title={`Disconnect ${label}?`}
      description={onlyMethod ? `${label} is your only way to sign in. Set a password first (use "Forgot your password" on the login page), or this will be refused.` : `You will no longer be able to sign in with ${label}. Your password and other sign-in methods keep working.`}
      submitLabel="Disconnect" action={disconnectAction.bind(null, provider)} />
  )
}
