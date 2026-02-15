'use client'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm'
import { CopyButton } from '@/components/ui/copy-button'
import { ActionForm, Checkbox, FormMessage, SubmitButton, TextField, useFormResult } from '@/components/ui/form'
import { createWebhookAction, deleteWebhookAction, testWebhookAction, toggleWebhookAction } from './actions'

function Result() {
  const r = useFormResult()
  const secret = (r?.data as { secret?: string } | undefined)?.secret
  if (!r?.ok || !secret) return <FormMessage />
  return <div className="grid gap-2 rounded-lg bg-ok-soft p-3"><p role="status" className="text-sm font-medium text-ok">{r.message}</p><div className="flex flex-wrap items-center gap-2"><code className="break-all rounded bg-surface px-2 py-1 font-mono text-xs">{secret}</code><CopyButton value={secret} label="Copy secret" /></div></div>
}

export function CreateWebhookForm({ events }: { events: readonly string[] }) {
  const router = useRouter()
  return (
    <ActionForm action={createWebhookAction} className="grid max-w-xl gap-4" onSuccess={() => router.refresh()}>
      <TextField name="url" label="Endpoint URL" type="url" required placeholder="https://example.com/hooks/stow" hint="HTTPS only, and a public address. Stow posts JSON and signs it with Stow-Signature." />
      <fieldset className="grid gap-2"><legend className="text-sm font-medium text-ink">Events</legend><div className="grid gap-2 sm:grid-cols-2">{events.map((e) => <Checkbox key={e} name="events" value={e} label={<span className="font-mono text-xs">{e}</span>} defaultChecked={e !== 'signedurl.accessed'} />)}</div></fieldset>
      <Result />
      <div><SubmitButton pendingLabel="Adding">Add endpoint</SubmitButton></div>
    </ActionForm>
  )
}

export function EndpointActions({ id, enabled }: { id: string; enabled: boolean }) {
  const router = useRouter()
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ActionForm action={testWebhookAction.bind(null, id)} toastOnSuccess onSuccess={() => router.refresh()}><SubmitButton size="sm" variant="secondary" pendingLabel="Queuing">Send test</SubmitButton></ActionForm>
      <ActionForm action={toggleWebhookAction.bind(null, id, !enabled)} toastOnSuccess onSuccess={() => router.refresh()}><SubmitButton size="sm" variant="secondary" pendingLabel="Saving">{enabled ? 'Pause' : 'Resume'}</SubmitButton></ActionForm>
      <ConfirmAction trigger={<Button size="sm" variant="ghost">Remove</Button>} title="Remove this endpoint?" description="No more events are sent to it. Its delivery history is removed." submitLabel="Remove endpoint" action={deleteWebhookAction.bind(null, id)} />
    </div>
  )
}
