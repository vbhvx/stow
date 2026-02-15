'use client'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm'
import { CopyButton } from '@/components/ui/copy-button'
import { ActionForm, Checkbox, FormMessage, SelectField, SubmitButton, TextField, useFormResult } from '@/components/ui/form'
import { createKeyAction, revokeKeyAction } from './actions'

function Result() {
  const r = useFormResult()
  const key = (r?.data as { key?: string } | undefined)?.key
  if (!r?.ok || !key) return <FormMessage />
  return <div className="grid gap-2 rounded-lg bg-ok-soft p-3"><p role="status" className="text-sm font-medium text-ok">{r.message}</p><div className="flex flex-wrap items-center gap-2"><code className="break-all rounded bg-surface px-2 py-1 font-mono text-xs">{key}</code><CopyButton value={key} label="Copy key" /></div></div>
}

export function CreateKeyForm({ buckets }: { buckets: { id: string; slug: string }[] }) {
  const router = useRouter()
  return (
    <ActionForm action={createKeyAction} className="grid max-w-xl gap-4" onSuccess={() => router.refresh()}>
      <TextField name="name" label="Name" required maxLength={60} placeholder="Production uploader" />
      <SelectField name="permission" label="Permission" defaultValue="write" hint="Read downloads and lists. Write also uploads, deletes your own objects and makes links. Admin also manages buckets, rules and lifecycle.">
        <option value="read">Read</option><option value="write">Write</option><option value="admin">Admin</option>
      </SelectField>
      <fieldset className="grid gap-2"><legend className="text-sm font-medium text-ink">Buckets</legend>
        <p className="text-[13px] text-muted">Tick none for every bucket, including ones created later.</p>
        <div className="flex flex-wrap gap-x-5 gap-y-2">{buckets.map((b) => <Checkbox key={b.id} name="bucket" value={b.id} label={<span className="font-mono text-xs">{b.slug}</span>} />)}</div>
      </fieldset>
      <TextField name="days" label="Expires after (days)" type="number" min={1} max={730} optional />
      <Result />
      <div><SubmitButton pendingLabel="Creating">Create key</SubmitButton></div>
    </ActionForm>
  )
}

export function RevokeKey({ id, name }: { id: string; name: string }) {
  return <ConfirmAction trigger={<Button size="sm" variant="secondary" aria-label={`Revoke ${name}`}>Revoke</Button>} title={`Revoke ${name}?`} description="Anything using this key stops working at once. This cannot be undone." submitLabel="Revoke key" action={revokeKeyAction.bind(null, id)} />
}
