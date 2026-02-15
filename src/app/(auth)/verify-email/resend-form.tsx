'use client'
import { ActionForm, FormMessage, SubmitButton } from '@/components/ui/form'
import { resendVerificationAction } from './actions'

export function ResendForm() {
  return (
    <ActionForm action={resendVerificationAction} className="grid gap-3">
      <SubmitButton variant="secondary" pendingLabel="Sending">Resend email</SubmitButton>
      <FormMessage />
    </ActionForm>
  )
}
