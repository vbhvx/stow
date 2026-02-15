'use client'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm'
import { ActionForm, FormMessage, SubmitButton, TextField } from '@/components/ui/form'
import { addCardAction, defaultCardAction, removeCardAction } from './actions'

export function AddCardForm() {
  const router = useRouter()
  return (
    <ActionForm action={addCardAction} className="grid max-w-md gap-4" onSuccess={() => router.refresh()} resetOnSuccess toastOnSuccess>
      <TextField name="number" label="Card number" inputMode="numeric" autoComplete="off" required placeholder="4242 4242 4242 4242" hint="Simulated. 4242 4242 4242 4242 works; nothing is charged." />
      <div className="grid grid-cols-2 gap-4"><TextField name="month" label="Month" type="number" min={1} max={12} required defaultValue={12} /><TextField name="year" label="Year" type="number" min={2026} max={2100} required defaultValue={2030} /></div>
      <FormMessage />
      <div><SubmitButton pendingLabel="Saving">Add simulated card</SubmitButton></div>
    </ActionForm>
  )
}

export function CardActions({ id, isDefault }: { id: string; isDefault: boolean }) {
  const router = useRouter()
  return (
    <div className="flex flex-wrap items-center gap-2">
      {!isDefault && <ActionForm action={defaultCardAction.bind(null, id)} toastOnSuccess onSuccess={() => router.refresh()}><SubmitButton size="sm" variant="secondary" pendingLabel="Saving">Make default</SubmitButton></ActionForm>}
      <ConfirmAction trigger={<Button size="sm" variant="ghost">Remove</Button>} title="Remove this card?" description="Paid plans need a card on file." submitLabel="Remove card" action={removeCardAction.bind(null, id)} />
    </div>
  )
}
