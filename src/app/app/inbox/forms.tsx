'use client'
import { ActionForm, FormMessage, SubmitButton, TextAreaField, TextField } from '@/components/ui/form'
import { newThreadAction, replyAction, threadStatusAction } from './actions'

export function NewThreadForm({ defaultSubject }: { defaultSubject?: string }) {
  return (
    <ActionForm action={newThreadAction} className="grid max-w-xl gap-4">
      <TextField name="subject" label="Subject" required maxLength={140} defaultValue={defaultSubject} />
      <TextAreaField name="body" label="What do you need?" required rows={5} maxLength={4000} />
      <FormMessage />
      <div><SubmitButton pendingLabel="Sending">Send to support</SubmitButton></div>
    </ActionForm>
  )
}

export function ReplyForm({ id }: { id: string }) {
  return (
    <ActionForm action={replyAction.bind(null, id)} className="grid gap-3" resetOnSuccess>
      <TextAreaField name="body" label="Reply" required rows={4} maxLength={4000} />
      <FormMessage />
      <div><SubmitButton pendingLabel="Sending">Send reply</SubmitButton></div>
    </ActionForm>
  )
}

export function StatusForm({ id, status }: { id: string; status: 'open' | 'closed' }) {
  return (
    <ActionForm action={threadStatusAction.bind(null, id, status === 'open' ? 'closed' : 'open')} toastOnSuccess>
      <SubmitButton variant="secondary" size="sm" pendingLabel="Saving">{status === 'open' ? 'Close conversation' : 'Reopen conversation'}</SubmitButton>
    </ActionForm>
  )
}
