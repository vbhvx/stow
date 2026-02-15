'use client'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { ConfirmAction, ConfirmDestructive } from '@/components/ui/confirm'
import { CopyButton } from '@/components/ui/copy-button'
import { ActionForm, Checkbox, FormMessage, SelectField, SubmitButton, TextAreaField, TextField, useFormResult } from '@/components/ui/form'
import { addBucketRuleAction, addObjectRuleAction, createLinkAction, deleteBucketAction, deleteObjectAction, removeObjectRuleAction, removeRuleAction, restoreObjectAction, revokeLinkAction, setAccessModeAction, updateBucketAction, updateObjectAction } from '../actions'
import { BucketFields } from './new-bucket'

export function MetadataForm({ id, version, metadata, tags, expiresAt, disabled }: { id: string; version: number; metadata: string; tags: string; expiresAt: string; disabled: boolean }) {
  return (
    <ActionForm action={updateObjectAction.bind(null, id, version)} className="grid gap-4" toastOnSuccess>
      <fieldset disabled={disabled} className="grid gap-4 disabled:opacity-70">
        <TextAreaField name="metadata" label="Metadata" defaultValue={metadata} rows={4} className="font-mono" placeholder={'project=apollo\nowner=billing'} hint="One key=value per line. Up to 20 keys and 2 KB. Keys are lowercase." />
        <TextField name="tags" label="Tags" defaultValue={tags} optional hint="Comma separated. Lifecycle rules can match a tag." />
        <TextField name="expiresAt" label="Delete after" type="datetime-local" defaultValue={expiresAt} optional hint="Local time. Its signed links stop at this moment too." />
        <FormMessage />
        <div><SubmitButton pendingLabel="Saving">Save changes</SubmitButton></div>
      </fieldset>
    </ActionForm>
  )
}

export function DeleteObjectButton({ id, name }: { id: string; name: string }) {
  return <ConfirmAction trigger={<Button variant="danger" size="sm">Delete</Button>} title={`Delete ${name}?`} description="It becomes unreadable at once and its signed links stop. You can restore it for 7 days." submitLabel="Delete object" action={deleteObjectAction.bind(null, id)} />
}

export function RestoreButton({ id }: { id: string }) {
  const router = useRouter()
  return (
    <ActionForm action={restoreObjectAction.bind(null, id)} onSuccess={() => router.refresh()}>
      <SubmitButton size="sm" pendingLabel="Restoring">Restore object</SubmitButton><FormMessage className="mt-2" />
    </ActionForm>
  )
}

const ACTIONS = [['read', 'Read'], ['write', 'Write'], ['delete', 'Delete'], ['share', 'Share']] as const

function RuleFields() {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="effect" label="Effect" defaultValue="deny"><option value="deny">Deny</option><option value="allow">Allow</option></SelectField>
        <SelectField name="principalType" label="Applies to" defaultValue="role"><option value="role">A role</option><option value="user">A person (user id)</option><option value="api_key">An API key (key id)</option><option value="any">Everyone</option></SelectField>
      </div>
      <TextField name="principalRef" label="Role, user id or key id" optional placeholder="viewer" hint="For a role use owner, admin, member or viewer. Ignored for Everyone." />
      <fieldset className="grid gap-2"><legend className="text-sm font-medium text-ink">Actions</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">{ACTIONS.map(([v, l]) => <Checkbox key={v} name="actions" value={v} label={l} defaultChecked={v === 'read'} />)}</div>
      </fieldset>
    </>
  )
}

export function AccessModeForm({ id, mode, disabled }: { id: string; mode: 'workspace' | 'owner'; disabled: boolean }) {
  return (
    <ActionForm action={setAccessModeAction.bind(null, id)} className="grid gap-3" toastOnSuccess>
      <fieldset disabled={disabled} className="grid gap-3">
        <SelectField name="accessMode" label="Who can use this object" defaultValue={mode} hint="Explicit rules below can still allow or deny specific people.">
          <option value="workspace">Everyone in the workspace, by role</option>
          <option value="owner">Only its owner and admins</option>
        </SelectField>
        <div><SubmitButton size="sm" pendingLabel="Saving">Save access mode</SubmitButton></div>
      </fieldset>
    </ActionForm>
  )
}

export function AddObjectRuleForm({ id }: { id: string }) {
  const router = useRouter()
  return (
    <ActionForm action={addObjectRuleAction.bind(null, id)} className="grid gap-4" onSuccess={() => router.refresh()} resetOnSuccess toastOnSuccess>
      <RuleFields /><FormMessage />
      <div><SubmitButton size="sm" variant="secondary" pendingLabel="Adding">Add rule</SubmitButton></div>
    </ActionForm>
  )
}

export function RemoveObjectRule({ id, ruleId }: { id: string; ruleId: string }) {
  const router = useRouter()
  return <ActionForm action={removeObjectRuleAction.bind(null, id, ruleId)} onSuccess={() => router.refresh()}><SubmitButton size="sm" variant="ghost" pendingLabel="Removing">Remove</SubmitButton></ActionForm>
}

function LinkResult() {
  const r = useFormResult()
  const d = r?.data as { url?: string; path?: string } | undefined
  if (!r?.ok || !d?.url) return <FormMessage />
  return (
    <div className="grid gap-2 rounded-lg bg-ok-soft p-3">
      <p role="status" className="text-sm font-medium text-ok">{r.message}</p>
      <code className="break-all rounded bg-surface px-2 py-1 font-mono text-xs">{d.url}</code>
      <div className="flex gap-2"><CopyButton value={d.url} label="Copy link" /><a href={d.path} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center rounded-lg border border-line-strong px-3 text-[13px] font-medium hover:bg-surface-2">Open in new tab</a></div>
    </div>
  )
}

/** Time limit as a number and a unit: 10 seconds up to 7 days. */
export function CreateLinkForm({ id, disabled }: { id: string; disabled: boolean }) {
  const router = useRouter()
  return (
    <ActionForm action={createLinkAction.bind(null, id)} className="grid gap-4" onSuccess={() => router.refresh()}>
      <fieldset disabled={disabled} className="grid gap-4 disabled:opacity-60">
        <div className="grid grid-cols-[1fr_1fr] gap-4">
          <TextField name="amount" label="Lasts" type="number" min={1} step="any" defaultValue={1} required />
          <SelectField name="unit" label="Unit" defaultValue="3600"><option value="1">seconds</option><option value="60">minutes</option><option value="3600">hours</option><option value="86400">days</option></SelectField>
        </div>
        <p className="-mt-2 text-[13px] text-muted">Between 10 seconds and 7 days. A link never outlives its object.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField name="maxDownloads" label="Download limit" type="number" min={1} optional hint="Empty means unlimited." />
          <SelectField name="disposition" label="Opens as" defaultValue="attachment"><option value="attachment">Download</option><option value="inline">Show in browser (safe types only)</option></SelectField>
        </div>
        <TextField name="ipAllow" label="Only from these addresses" optional placeholder="203.0.113.0/24" hint="IPs or IPv4 ranges, comma separated." />
        <TextField name="label" label="Label" optional maxLength={80} placeholder="Sent to the auditors" />
        <LinkResult />
        <div><SubmitButton pendingLabel="Creating">Create link</SubmitButton></div>
      </fieldset>
    </ActionForm>
  )
}

export function RevokeLinkButton({ id }: { id: string }) {
  return <ConfirmAction trigger={<Button variant="secondary" size="sm">Revoke</Button>} title="Revoke this link?" description="Anyone holding it can no longer open the file. This cannot be undone; create a new link if needed." submitLabel="Revoke link" action={revokeLinkAction.bind(null, id)} />
}

export function BucketSettingsForm({ id, defaults }: { id: string; defaults: { visibility: string; mime: string; maxMb: string; ttlDays: string } }) {
  return (
    <ActionForm action={updateBucketAction.bind(null, id)} className="grid max-w-xl gap-4" toastOnSuccess>
      <BucketFields defaults={defaults} /><FormMessage />
      <div><SubmitButton pendingLabel="Saving">Save settings</SubmitButton></div>
    </ActionForm>
  )
}

export function AddBucketRuleForm({ id }: { id: string }) {
  const router = useRouter()
  return (
    <ActionForm action={addBucketRuleAction.bind(null, id)} className="grid max-w-xl gap-4" onSuccess={() => router.refresh()} resetOnSuccess toastOnSuccess>
      <TextField name="prefix" label="Only under this prefix" optional placeholder="invoices/" hint="Empty applies to the whole bucket." />
      <RuleFields /><FormMessage />
      <div><SubmitButton variant="secondary" pendingLabel="Adding">Add rule</SubmitButton></div>
    </ActionForm>
  )
}

export function RemoveBucketRule({ id }: { id: string }) {
  const router = useRouter()
  return <ActionForm action={removeRuleAction.bind(null, id)} onSuccess={() => router.refresh()}><SubmitButton size="sm" variant="ghost" pendingLabel="Removing">Remove</SubmitButton></ActionForm>
}

export function DeleteBucketButton({ id, slug, objects }: { id: string; slug: string; objects: number }) {
  return (
    <ConfirmDestructive trigger={<Button variant="danger">Delete bucket</Button>} title={`Delete ${slug}?`}
      description={objects > 0 ? `It holds ${objects} object${objects === 1 ? '' : 's'}. Deleting forces them into the 7-day deleted state and revokes their links.` : 'The bucket is empty.'}
      confirmValue={slug} submitLabel={objects > 0 ? 'Delete bucket and objects' : 'Delete bucket'} action={deleteBucketAction.bind(null, id)} hidden={{ force: '1' }} />
  )
}
