'use client'
import Link from 'next/link'
import { useState } from 'react'
import { ActionForm, FormMessage, SubmitButton, TextField, useFormResult } from '@/components/ui/form'
import { resetPasswordAction } from './actions'

function TokenProblem() {
  const s = useFormResult()
  if (!s || s.ok || !s.code?.startsWith('TOKEN_')) return null
  return <p className="text-sm text-ink-2"><Link href="/forgot-password" className="font-medium text-accent underline underline-offset-2">Request a new reset link</Link></p>
}

export function ResetForm({ token }: { token: string }) {
  const [len, setLen] = useState(0)
  return (
    <ActionForm action={resetPasswordAction.bind(null, token)} className="grid gap-4">
      <TextField name="password" label="New password" type="password" autoComplete="new-password" required minLength={12}
        onChange={(e) => setLen(e.target.value.length)}
        hint={<span aria-live="polite">{len >= 12 ? 'Long enough. ' : `${len} of 12 characters minimum. `}We also check it against known data breaches.</span>} />
      <TextField name="confirm" label="Confirm new password" type="password" autoComplete="new-password" required />
      <FormMessage />
      <TokenProblem />
      <SubmitButton pendingLabel="Saving" className="w-full">Save new password</SubmitButton>
    </ActionForm>
  )
}
