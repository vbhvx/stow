'use client'
import { ActionForm, SubmitButton } from '@/components/ui/form'
import { revokeOthersAction, revokeSessionAction } from './sessions-actions'

export function RevokeButton({ id, device }: { id: string; device: string }) {
  return (
    <ActionForm action={revokeSessionAction.bind(null, id)} toastOnSuccess>
      <SubmitButton variant="secondary" size="sm" pendingLabel="Signing out" aria-label={`Revoke ${device}`}>Revoke</SubmitButton>
    </ActionForm>
  )
}

export function RevokeOthersButton() {
  return (
    <ActionForm action={revokeOthersAction} toastOnSuccess>
      <SubmitButton variant="secondary" pendingLabel="Signing out">Sign out other devices</SubmitButton>
    </ActionForm>
  )
}
