'use client'
import { useState, type ReactNode } from 'react'
import { ActionForm, FormMessage, SubmitButton, TextField, type ActionState } from './form'
import { Button } from './button'
import { Dialog, DialogClose, DialogContent, DialogTrigger } from './dialog'

/**
 * Type-the-slug confirmation for archive / delete. The matching value is posted as `confirm`;
 * the server action re-checks it, so the button state is only a convenience.
 */
export function ConfirmDestructive({ trigger, title, description, confirmValue, confirmLabel, action, submitLabel, hidden, passwordLabel }: {
  trigger: ReactNode
  title: string
  description: ReactNode
  /** Text the person must type. Omit when the password alone is the confirmation. */
  confirmValue?: string
  confirmLabel?: string
  submitLabel: string
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>
  hidden?: Record<string, string>
  /** Adds a password field (posted as `password`); the server verifies it. Accounts without a password get an emailed-code prompt. */
  passwordLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [pw, setPw] = useState('')
  const ready = (confirmValue === undefined || typed === confirmValue) && (!passwordLabel || pw.length > 0)
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setTyped(''); setPw('') } }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={title} description={description}>
        <ActionForm action={action} className="grid gap-4" onSuccess={() => setOpen(false)}>
          {Object.entries(hidden ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          {confirmValue !== undefined && (
            <TextField name="confirm" label={confirmLabel ?? `Type ${confirmValue} to confirm`} autoComplete="off" autoCapitalize="none" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} />
          )}
          {passwordLabel && (
            <TextField name="password" label={passwordLabel} type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          )}
          <FormMessage />
          <div className="flex justify-end gap-2">
            <DialogClose asChild><Button type="button" variant="secondary">Cancel</Button></DialogClose>
            <SubmitButton variant="danger" disabled={!ready}>{submitLabel}</SubmitButton>
          </div>
        </ActionForm>
      </DialogContent>
    </Dialog>
  )
}

/** Plain confirm dialog for reversible but consequential actions. */
export function ConfirmAction({ trigger, title, description, action, submitLabel, hidden, tone = 'danger' }: {
  trigger: ReactNode; title: string; description: ReactNode; submitLabel: string
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>
  hidden?: Record<string, string>; tone?: 'danger' | 'primary'
}) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={title} description={description}>
        <ActionForm action={action} className="grid gap-4" onSuccess={() => setOpen(false)}>
          {Object.entries(hidden ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <FormMessage />
          <div className="flex justify-end gap-2">
            <DialogClose asChild><Button type="button" variant="secondary">Cancel</Button></DialogClose>
            <SubmitButton variant={tone === 'danger' ? 'danger' : 'primary'}>{submitLabel}</SubmitButton>
          </div>
        </ActionForm>
      </DialogContent>
    </Dialog>
  )
}
