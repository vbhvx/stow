'use client'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { ActionForm, FormMessage, SubmitButton, TextField, useFormResult } from '@/components/ui/form'
import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { ConfirmAction } from '@/components/ui/confirm'
import { Notice } from '@/components/ui/surface'
import { beginTotpSetupAction, changePasswordAction, confirmTotpSetupAction, disableTotpAction, regenerateCodesAction, setEmailOtpAction } from './actions'

export function ChangePasswordForm() {
  const [len, setLen] = useState(0)
  return (
    <ActionForm action={changePasswordAction} className="grid max-w-md gap-4" resetOnSuccess>
      <TextField name="current" label="Current password" type="password" autoComplete="current-password" required />
      <TextField name="next" label="New password" type="password" autoComplete="new-password" required minLength={12} onChange={(e) => setLen(e.target.value.length)}
        hint={<span aria-live="polite">{len >= 12 ? 'Long enough. ' : `${len} of 12 characters minimum. `}It is checked against known data breaches when you save.</span>} />
      <TextField name="confirm" label="Confirm new password" type="password" autoComplete="new-password" required />
      <FormMessage />
      <div><SubmitButton pendingLabel="Saving">Change password</SubmitButton></div>
    </ActionForm>
  )
}

/** Shown once, right after they are created. Copy and download are the only ways to keep them. */
export function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone?: () => void }) {
  const text = `Stow recovery codes\nEach code works once.\n\n${codes.join('\n')}\n`
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const a = document.createElement('a')
    a.href = url; a.download = 'stow-recovery-codes.txt'; a.click()
    URL.revokeObjectURL(url)
  }
  return (
    <div className="grid gap-4">
      <Notice tone="warn" title="Save these codes now">They are shown only once. Each works one time if you lose your authenticator app. Store them somewhere safe, away from your password.</Notice>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-lg bg-surface-2 p-4 font-mono text-sm text-ink" aria-label="Recovery codes">
        {codes.map((c) => <li key={c}>{c}</li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        <CopyButton value={codes.join('\n')} label="Copy all codes" size="md" />
        <Button type="button" variant="secondary" onClick={download}>Download as text file</Button>
        {onDone && <Button type="button" onClick={onDone}>I saved them</Button>}
      </div>
    </div>
  )
}

function CodesFromResult({ onDone }: { onDone?: () => void }) {
  const s = useFormResult()
  const codes = s?.ok ? (s.data?.codes as string[] | undefined) : undefined
  return codes ? <RecoveryCodes codes={codes} onDone={onDone} /> : null
}

export function TotpSetup() {
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const router = useRouter()
  if (done) return null
  if (!setup) {
    return (
      <div className="grid gap-2">
        <div><Button type="button" loading={pending} onClick={() => start(async () => {
          const r = await beginTotpSetupAction()
          if (r?.ok) setSetup({ secret: r.data!.secret as string, qr: r.data!.qr as string }); else setError(r?.error ?? 'Could not start setup.')
        })}>Set up authenticator app</Button></div>
        {error && <p role="alert" className="text-sm font-medium text-deny">{error}</p>}
      </div>
    )
  }
  return (
    <div className="grid max-w-md gap-5">
      <ol className="grid gap-5">
        <li className="grid gap-3">
          <p className="text-sm text-ink">Scan this code with an authenticator app, or type the key in by hand.</p>
          <img src={setup.qr} alt="QR code for your authenticator app" width={192} height={192} className="rounded-lg border border-line bg-white p-1" />
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded bg-surface-2 px-2 py-1.5 font-mono text-sm text-ink">{setup.secret}</code>
            <CopyButton value={setup.secret} label="Copy key" />
          </div>
        </li>
        <li>
          <ActionForm action={confirmTotpSetupAction} className="grid gap-3">
            <FinishOrConfirm onDone={() => { setDone(true); router.refresh() }} />
          </ActionForm>
        </li>
      </ol>
    </div>
  )
}

function FinishOrConfirm({ onDone }: { onDone: () => void }) {
  const s = useFormResult()
  if (s?.ok && Array.isArray(s.data?.codes)) return <RecoveryCodes codes={s.data.codes as string[]} onDone={onDone} />
  return (
    <>
      <TextField name="code" label="Enter the 6-digit code it shows" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7} required />
      <FormMessage />
      <div><SubmitButton pendingLabel="Checking">Turn on authenticator app</SubmitButton></div>
    </>
  )
}

export function RegenerateCodes({ remaining }: { remaining: number }) {
  const [hidden, setHidden] = useState(false)
  return (
    <ActionForm action={regenerateCodesAction} className="grid gap-3">
      <p className="text-sm text-ink-2">{remaining} of 10 recovery codes left. Making new ones cancels the old ones.</p>
      <ResultSwitch hidden={hidden} onDone={() => setHidden(true)} />
    </ActionForm>
  )
}

function ResultSwitch({ hidden, onDone }: { hidden: boolean; onDone: () => void }) {
  const s = useFormResult()
  if (s?.ok && !hidden) return <CodesFromResult onDone={onDone} />
  if (hidden) return <p role="status" className="text-sm font-medium text-accent">Saved. The new codes are active.</p>
  return (<><FormMessage /><div><SubmitButton variant="secondary" pendingLabel="Creating">Make new recovery codes</SubmitButton></div></>)
}

export function DisableTotp() {
  return (
    <ConfirmAction trigger={<Button type="button" variant="secondary">Turn off authenticator app</Button>} title="Turn off the authenticator app?"
      description="Sign-in will need only your password (and an email code, if you use those). Your recovery codes stop working." submitLabel="Turn off" action={disableTotpAction} />
  )
}

export function EmailCodeToggle({ enabled }: { enabled: boolean }) {
  return (
    <ActionForm action={setEmailOtpAction.bind(null, !enabled)} className="grid gap-2">
      <div><SubmitButton variant="secondary" pendingLabel="Saving">{enabled ? 'Turn off email codes' : 'Turn on email codes'}</SubmitButton></div>
      <FormMessage />
    </ActionForm>
  )
}
