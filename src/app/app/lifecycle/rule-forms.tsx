'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm'
import { ActionForm, FormMessage, SelectField, SubmitButton, TextField } from '@/components/ui/form'
import { createRuleAction, deleteRuleAction, dryRunRuleAction, previewRuleAction, runRuleAction, toggleRuleAction, updateRuleAction } from './actions'

const UNITS = [['60', 'minutes'], ['3600', 'hours'], ['86400', 'days']] as const

export interface RuleDefaults { name?: string; bucket?: string; prefix?: string; tag?: string | null; age?: number; unit?: string; since?: string; action?: string }

/** Splits a number of seconds into the largest whole unit. */
export function splitAge(seconds: number): { age: number; unit: string } {
  if (seconds % 86_400 === 0) return { age: seconds / 86_400, unit: '86400' }
  if (seconds % 3600 === 0) return { age: seconds / 3600, unit: '3600' }
  return { age: seconds / 60, unit: '60' }
}

function Fields({ buckets, d, lockBucket }: { buckets: { slug: string }[]; d: RuleDefaults; lockBucket?: boolean }) {
  return (
    <>
      <TextField name="name" label="Rule name" defaultValue={d.name ?? ''} required maxLength={80} placeholder="Expire tmp/ after 24 hours" />
      <SelectField name="bucket" label="Bucket" defaultValue={d.bucket ?? buckets[0]?.slug} disabled={lockBucket}>{buckets.map((b) => <option key={b.slug} value={b.slug}>{b.slug}</option>)}</SelectField>
      {lockBucket && <input type="hidden" name="bucket" value={d.bucket} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="prefix" label="Only keys starting with" optional defaultValue={d.prefix ?? ''} placeholder="tmp/" />
        <TextField name="tag" label="Only objects tagged" optional defaultValue={d.tag ?? ''} placeholder="scratch" />
      </div>
      <div className="grid grid-cols-[1fr_1fr] gap-4">
        <TextField name="age" label="Older than" type="number" min={1} step="any" required defaultValue={d.age ?? 1} />
        <SelectField name="unit" label="Unit" defaultValue={d.unit ?? '86400'}>{UNITS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</SelectField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="since" label="Counted from" defaultValue={d.since ?? 'created'}><option value="created">When it became available</option><option value="last_access">Its last read</option></SelectField>
        <SelectField name="action" label="Then" defaultValue={d.action ?? 'expire'}><option value="expire">Delete it (kept 7 days, then removed)</option><option value="mark_cold">Mark it cold (a flag only; bytes stay)</option></SelectField>
      </div>
    </>
  )
}

/** New rule: Preview shows the count first; saving creates the rule turned off so nothing is deleted before you decide. */
export function NewRuleForm({ buckets, defaults }: { buckets: { slug: string }[]; defaults?: RuleDefaults }) {
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  return (
    <ActionForm action={createRuleAction} className="grid max-w-xl gap-4">
      <Fields buckets={buckets} d={defaults ?? {}} />
      <div className="grid gap-2 rounded-lg border border-line bg-surface-2/60 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="secondary" size="sm" onClick={async (e) => {
            const f = (e.currentTarget as HTMLElement).closest('form')
            if (!f) return
            const r = await previewRuleAction(null, new FormData(f))
            setPreview(r?.ok ? r.message ?? null : null); setError(r?.ok ? null : r?.error ?? 'Could not preview.')
          }}>Preview what it would delete</Button>
        </div>
        <p role="status" aria-live="polite" className={error ? 'text-sm text-deny' : 'text-sm font-medium text-ink'}>{error ?? preview ?? 'A dry run counts the objects and bytes the rule matches right now.'}</p>
      </div>
      <FormMessage />
      <div><SubmitButton pendingLabel="Saving">Save rule (turned off)</SubmitButton></div>
    </ActionForm>
  )
}

export function EditRuleForm({ id, buckets, d }: { id: string; buckets: { slug: string }[]; d: RuleDefaults }) {
  return (
    <ActionForm action={updateRuleAction.bind(null, id)} className="grid max-w-xl gap-4" toastOnSuccess>
      <Fields buckets={buckets} d={d} lockBucket />
      <FormMessage />
      <div><SubmitButton pendingLabel="Saving">Save changes</SubmitButton></div>
    </ActionForm>
  )
}

export function RuleActions({ id, enabled, canManage }: { id: string; enabled: boolean; canManage: boolean }) {
  const router = useRouter()
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ActionForm action={dryRunRuleAction.bind(null, id)} toastOnSuccess onSuccess={() => router.refresh()}><SubmitButton size="sm" variant="secondary" pendingLabel="Counting">Dry run</SubmitButton></ActionForm>
      {canManage && (
        <>
          <ActionForm action={toggleRuleAction.bind(null, id, !enabled)} toastOnSuccess onSuccess={() => router.refresh()}><SubmitButton size="sm" variant={enabled ? 'secondary' : 'primary'} pendingLabel="Saving">{enabled ? 'Turn off' : 'Turn on'}</SubmitButton></ActionForm>
          {enabled && <ActionForm action={runRuleAction.bind(null, id)} toastOnSuccess onSuccess={() => router.refresh()}><SubmitButton size="sm" variant="secondary" pendingLabel="Running">Run now</SubmitButton></ActionForm>}
          <ConfirmAction trigger={<Button size="sm" variant="ghost">Delete</Button>} title="Delete this rule?" description="Its run history goes with it. Objects it already expired stay in their 7-day window." submitLabel="Delete rule" action={deleteRuleAction.bind(null, id)} />
        </>
      )}
    </div>
  )
}
