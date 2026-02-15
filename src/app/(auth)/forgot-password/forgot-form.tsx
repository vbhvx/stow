'use client'
import { useState } from 'react'
import { ActionForm, FormMessage, SubmitButton, TextField } from '@/components/ui/form'
import { Notice } from '@/components/ui/surface'
import { forgotPasswordAction } from './actions'

export function ForgotForm({ devInbox }: { devInbox: boolean }) {
  const [sent, setSent] = useState<string | null>(null)
  if (sent) return (
    <Notice tone="accent" title="Check your inbox">
      {sent}{devInbox && <> Development: the message is in the <a className="underline underline-offset-2" href="/dev/mail">dev inbox</a>.</>}
    </Notice>
  )
  return (
    <ActionForm action={forgotPasswordAction} className="grid gap-4" onSuccess={(s) => setSent(s.message ?? 'Check your inbox.')}>
      <TextField name="email" label="Email address" type="email" autoComplete="email" required />
      <FormMessage />
      <SubmitButton pendingLabel="Sending" className="w-full">Send reset link</SubmitButton>
    </ActionForm>
  )
}
