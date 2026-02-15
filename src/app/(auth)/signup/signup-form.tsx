'use client'
import { useState } from 'react'
import { ActionForm, FormMessage, SubmitButton, TextField } from '@/components/ui/form'
import { signupAction } from './actions'

export function SignupForm({ defaultEmail, plan, next }: { defaultEmail?: string; plan?: string; next?: string }) {
  const [len, setLen] = useState(0)
  return (
    <ActionForm action={signupAction} className="grid gap-4">
      {plan && <input type="hidden" name="plan" value={plan} />}
      {next && <input type="hidden" name="next" value={next} />}
      <TextField name="displayName" label="Your name" autoComplete="name" required maxLength={80} />
      <TextField name="email" label="Work email" type="email" autoComplete="email" defaultValue={defaultEmail} required />
      <TextField name="password" label="Password" type="password" autoComplete="new-password" required minLength={8}
        onChange={(e) => setLen(e.target.value.length)}
        hint={<span aria-live="polite">{len >= 8 ? 'Long enough. ' : `${len} of 8 characters minimum. `}We also check it against known data breaches when you submit.</span>} />
      <FormMessage />
      <SubmitButton pendingLabel="Creating account" className="w-full">Create account</SubmitButton>
    </ActionForm>
  )
}
