'use client'
import { useRef, useState, useTransition, type KeyboardEvent } from 'react'
import { ActionForm, FormMessage, SubmitButton, TextField } from '@/components/ui/form'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { sendEmailCodeAction, verifyOtpAction } from './actions'

type Method = 'totp' | 'email' | 'recovery'
const LABEL: Record<Method, string> = { totp: 'Authenticator app', email: 'Email code', recovery: 'Recovery code' }

export function OtpForm({ methods, next, email, devInbox }: { methods: Method[]; next?: string; email: string; devInbox: boolean }) {
  const [method, setMethod] = useState<Method>(methods[0]!)
  const [info, setInfo] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()
  const tabs = useRef<(HTMLButtonElement | null)[]>([])

  const onKey = (e: KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const n = (i + d + methods.length) % methods.length
    setMethod(methods[n]!); tabs.current[n]?.focus()
  }
  const send = () => start(async () => {
    const r = await sendEmailCodeAction()
    setInfo({ ok: !!r?.ok, text: (r?.ok ? r.message : r?.error) ?? 'Could not send a code.' })
  })

  return (
    <div>
      <div role="tablist" aria-label="How to confirm" className="mb-5 flex gap-1 overflow-x-auto border-b border-line">
        {methods.map((m, i) => (
          <button key={m} ref={(el) => { tabs.current[i] = el }} type="button" role="tab" id={`otp-tab-${m}`} aria-selected={m === method} aria-controls="otp-panel" tabIndex={m === method ? 0 : -1}
            onClick={() => setMethod(m)} onKeyDown={(e) => onKey(e, i)}
            className={cn('-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm transition-colors', m === method ? 'border-accent font-medium text-ink' : 'border-transparent text-ink-2 hover:text-ink')}>
            {LABEL[m]}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="otp-panel" aria-labelledby={`otp-tab-${method}`} className="grid gap-4">
        {method === 'email' && (
          <div className="grid gap-2">
            <p className="text-sm text-ink-2">We email a 6-digit code to {email}.{devInbox && <> No mail provider is set up here, so look in the <a className="underline underline-offset-2" href="/dev/mail" target="_blank" rel="noreferrer">dev inbox</a>.</>}</p>
            <div><Button type="button" variant="secondary" onClick={send} loading={pending}>Send me a code</Button></div>
            {info && <p role={info.ok ? 'status' : 'alert'} className={cn('text-sm font-medium', info.ok ? 'text-accent' : 'text-deny')}>{info.text}</p>}
          </div>
        )}
        <ActionForm action={verifyOtpAction} className="grid gap-4" key={method}>
          <input type="hidden" name="method" value={method} />
          {next && <input type="hidden" name="next" value={next} />}
          {method === 'totp' && <TextField name="code" label="6-digit code from your app" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7} required autoFocus />}
          {method === 'email' && <TextField name="code" label="6-digit code from the email" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7} required />}
          {method === 'recovery' && <TextField name="code" label="Recovery code" hint="One of the 10 codes you saved when you turned on the authenticator app. Each works once." autoComplete="off" autoCapitalize="none" spellCheck={false} className="[&_input]:font-mono" required />}
          <FormMessage />
          <SubmitButton pendingLabel="Checking" className="w-full">Confirm and continue</SubmitButton>
        </ActionForm>
      </div>
    </div>
  )
}
