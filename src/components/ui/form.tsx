'use client'
import { createContext, useActionState, useContext, useEffect, useId, type ComponentProps, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'
import { Button } from './button'
import { Input, Select, Textarea } from './field'
import { useToast } from './toast'
import { cn } from '@/lib/utils'

export type ActionState = { ok: boolean; message?: string; error?: string; field?: string; code?: string; data?: Record<string, unknown> } | null

const FormCtx = createContext<ActionState>(null)
export const useFormResult = () => useContext(FormCtx)

/**
 * <form> bound to a server action. Field errors reach the matching <FormField name="..."> automatically;
 * a form-level error or success message appears in <FormMessage />. `toastOnSuccess` also raises a toast.
 */
export function ActionForm({ action, children, className, toastOnSuccess, onSuccess, resetOnSuccess }: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>
  children: ReactNode
  className?: string
  toastOnSuccess?: string | boolean
  onSuccess?: (s: NonNullable<ActionState>) => void
  resetOnSuccess?: boolean
}) {
  const [state, formAction] = useActionState(action, null)
  const { toast } = useToast()
  useEffect(() => {
    if (state?.ok) {
      if (toastOnSuccess) toast(typeof toastOnSuccess === 'string' ? toastOnSuccess : state.message ?? 'Saved')
      onSuccess?.(state)
    } else if (state && !state.ok && state.error && state.code === 'LIMIT_EXCEEDED') toast(state.error, 'error')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])
  return (
    <FormCtx.Provider value={state}>
      <form action={formAction} className={className} key={resetOnSuccess && state?.ok ? 'reset-' + Math.random() : undefined}>{children}</form>
    </FormCtx.Provider>
  )
}

export function FormMessage({ className }: { className?: string }) {
  const s = useFormResult()
  if (!s) return null
  if (s.ok) return s.message ? <p role="status" className={cn('text-sm font-medium text-accent', className)}>{s.message}</p> : null
  if (s.field) return null // shown on the field
  return <p role="alert" className={cn('rounded-lg bg-deny-soft px-3 py-2 text-sm font-medium text-deny', className)}>{s.error}</p>
}

type Common = { name: string; label: string; hint?: ReactNode; optional?: boolean; className?: string }
function useFieldError(name: string) {
  const s = useFormResult()
  return s && !s.ok && s.field === name ? s.error ?? null : null
}
function Shell({ name, label, hint, optional, className, children }: Common & { children: (p: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode }) {
  const id = useId()
  const error = useFieldError(name)
  const describedBy = [hint ? `${id}-h` : '', error ? `${id}-e` : ''].filter(Boolean).join(' ') || undefined
  return (
    <div className={cn('grid gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink">{label}{optional && <span className="ml-1.5 font-normal text-muted">optional</span>}</label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {hint && <p id={`${id}-h`} className="text-[13px] text-muted">{hint}</p>}
      {error && <p id={`${id}-e`} role="alert" className="text-[13px] font-medium text-deny">{error}</p>}
    </div>
  )
}

export const TextField = ({ name, label, hint, optional, className, ...p }: Common & Omit<ComponentProps<typeof Input>, 'name' | 'className'>) =>
  <Shell {...{ name, label, hint, optional, className }}>{(a) => <Input name={name} {...a} {...p} />}</Shell>
export const TextAreaField = ({ name, label, hint, optional, className, ...p }: Common & Omit<ComponentProps<typeof Textarea>, 'name' | 'className'>) =>
  <Shell {...{ name, label, hint, optional, className }}>{(a) => <Textarea name={name} {...a} {...p} />}</Shell>
export const SelectField = ({ name, label, hint, optional, className, children, ...p }: Common & Omit<ComponentProps<typeof Select>, 'name' | 'className'>) =>
  <Shell {...{ name, label, hint, optional, className }}>{(a) => <Select name={name} {...a} {...p}>{children}</Select>}</Shell>

export function SubmitButton({ children, pendingLabel, ...p }: ComponentProps<typeof Button> & { pendingLabel?: string }) {
  const { pending } = useFormStatus()
  return <Button type="submit" loading={pending} {...p}>{pending && pendingLabel ? pendingLabel : children}</Button>
}

export function Checkbox({ name, label, hint, defaultChecked, value, disabled }: { name: string; label: ReactNode; hint?: ReactNode; defaultChecked?: boolean; value?: string; disabled?: boolean }) {
  const id = useId()
  return (
    <div className="flex items-start gap-3">
      <input id={id} type="checkbox" name={name} value={value ?? 'on'} defaultChecked={defaultChecked} disabled={disabled} className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]" aria-describedby={hint ? `${id}-h` : undefined} />
      <label htmlFor={id} className="text-sm text-ink">{label}{hint && <span id={`${id}-h`} className="block text-[13px] text-muted">{hint}</span>}</label>
    </div>
  )
}
