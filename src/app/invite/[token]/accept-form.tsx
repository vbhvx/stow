'use client'
import { ActionForm, FormMessage, SubmitButton } from '@/components/ui/form'
import { acceptInviteAction } from './actions'

export function AcceptForm({ token, orgName }: { token: string; orgName: string }) {
  return (
    <ActionForm action={acceptInviteAction.bind(null, token)} className="grid gap-3">
      <FormMessage />
      <SubmitButton pendingLabel="Joining" className="w-full">Accept invitation</SubmitButton>
      <p className="text-[13px] text-muted">You join {orgName} with the role shown above.</p>
    </ActionForm>
  )
}
