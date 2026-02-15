'use client'
import Link from 'next/link'
import { useState } from 'react'
import { ActionForm, FormMessage, SubmitButton, TextField, useFormResult } from '@/components/ui/form'
import { Button } from '@/components/ui/button'
import { loginAction } from './actions'

export function LoginForm({ next, defaultEmail }: { next?: string; defaultEmail?: string }) {
  // Controlled so the values survive a failed attempt: React clears uncontrolled fields after every action,
  // and "Reactivate and log in" must be able to resubmit what was typed.
  const [email, setEmail] = useState(defaultEmail ?? '')
  const [password, setPassword] = useState('')
  return (
    <ActionForm action={loginAction} className="grid gap-4">
      {next && <input type="hidden" name="next" value={next} />}
      <TextField name="email" label="Email address" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <TextField name="password" label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required
        hint={<Link href="/forgot-password" className="underline underline-offset-2">Forgot your password?</Link>} />
      <FormMessage />
      <ReactivateOrLogin />
    </ActionForm>
  )
}

/** A deactivated account sees an explicit "Reactivate and log in" button; logging in never reactivates silently. */
function ReactivateOrLogin() {
  const result = useFormResult()
  const deactivated = result?.ok === false && result.code === 'ACCOUNT_DEACTIVATED'
  return deactivated ? (
    <div className="grid gap-2">
      <SubmitButton name="reactivate" value="1" pendingLabel="Reactivating" className="w-full">Reactivate and log in</SubmitButton>
      <p className="text-[13px] text-muted">Your buckets and objects are still here. API keys and signed links start working again.</p>
    </div>
  ) : <SubmitButton pendingLabel="Logging in" className="w-full">Log in</SubmitButton>
}
void Button
