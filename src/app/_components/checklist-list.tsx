'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { buttonClass, Button } from '@/components/ui/button'
import { ActionForm, FormMessage, SelectField, SubmitButton, TextField, useFormResult } from '@/components/ui/form'
import { CopyButton } from '@/components/ui/copy-button'
import { cn } from '@/lib/utils'
import type { Checklist, ChecklistItem } from '@/app/_lib/checklist'
import { ResendVerification } from './resend-verification'
import { addSampleRuleAction, createFirstBucketAction, createSampleKeyAction, createSampleLinkAction, previewSampleRuleAction, uploadSampleAction } from './checklist-actions'

function StateIcon({ state }: { state: ChecklistItem['state'] }) {
  const common = { 'aria-hidden': true, viewBox: '0 0 20 20', className: 'mt-0.5 size-5 shrink-0', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
  if (state === 'done') return <svg {...common} className={cn(common.className, 'text-ok')}><circle cx="10" cy="10" r="8" /><path d="m6.5 10.2 2.3 2.3 4.7-5" /></svg>
  if (state === 'skipped') return <svg {...common} className={cn(common.className, 'text-muted')}><circle cx="10" cy="10" r="8" strokeDasharray="3 2.5" /><path d="M7 10h6" /></svg>
  return <svg {...common} className={cn(common.className, 'text-muted')}><circle cx="10" cy="10" r="8" /></svg>
}

const STATE_TEXT = { done: 'Done', todo: 'To do', skipped: 'Skipped' } as const

function Result() {
  const r = useFormResult()
  if (!r?.ok) return <FormMessage />
  const d = r.data as { path?: string; url?: string; key?: string } | undefined
  return (
    <div className="grid gap-2">
      <p role="status" className="text-sm font-medium text-ok">{r.message}</p>
      {d?.path && (
        <div className="flex flex-wrap items-center gap-2">
          <a href={d.path} target="_blank" rel="noreferrer" className={buttonClass('primary', 'sm')}>Open the link in a new tab</a>
          <CopyButton value={d.url ?? d.path} label="Copy link" />
        </div>
      )}
      {d?.key && <div className="flex flex-wrap items-center gap-2"><code className="break-all rounded bg-surface-2 px-2 py-1 font-mono text-xs">{d.key}</code><CopyButton value={d.key} label="Copy key" /></div>}
    </div>
  )
}

/** Polls the server while an upload is still being checked, so the step flips to "Done" by itself. */
function Watch({ active }: { active: boolean }) {
  const router = useRouter()
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => router.refresh(), 1500)
    return () => clearInterval(t)
  }, [active, router])
  return null
}

function Tools({ item, list }: { item: ChecklistItem; list: Checklist }) {
  const [view, setView] = useState<'idle' | 'busy'>('idle')
  void view; void setView
  const router = useRouter()
  if (item.key === 'bucket') {
    return <ActionForm action={async () => createFirstBucketAction()} onSuccess={() => router.refresh()}><Result /><SubmitButton size="sm" variant="secondary" pendingLabel="Creating">Create my-first-bucket</SubmitButton></ActionForm>
  }
  if (item.key === 'upload') {
    const pending = list.latestObject && ['pending', 'verifying'].includes(list.latestObject.state)
    return (
      <div className="grid gap-2">
        {pending ? <p role="status" className="text-sm text-ink-2">Checking <span className="font-mono text-xs">{list.latestObject!.key}</span>: size, checksum and content type. {list.latestObject!.state === 'verifying' ? 'Verifying' : 'Waiting'}...</p> : null}
        {list.latestObject?.state === 'rejected' && <p className="text-sm text-deny">The last upload was rejected. Try the sample again.</p>}
        <ActionForm action={async () => uploadSampleAction()} onSuccess={() => router.refresh()}>
          <SubmitButton size="sm" variant="secondary" pendingLabel="Uploading" disabled={!list.firstBucket || !!pending}>Upload a sample file</SubmitButton>
          <Result />
        </ActionForm>
        <Watch active={!!pending} />
      </div>
    )
  }
  if (item.key === 'link') {
    return (
      <ActionForm action={createSampleLinkAction} className="grid gap-3" onSuccess={() => router.refresh()}>
        <SelectField name="ttl" label="Link lasts" defaultValue="3600" className="max-w-xs">
          <option value="60">1 minute</option><option value="3600">1 hour</option><option value="86400">1 day</option><option value="604800">7 days</option>
        </SelectField>
        <div><SubmitButton size="sm" variant="secondary" pendingLabel="Creating" disabled={!list.availableObjectId}>Create signed link</SubmitButton></div>
        <Result />
      </ActionForm>
    )
  }
  if (item.key === 'access') return <p className="text-sm text-ink-2">Open the link from the step above in a new tab, then refresh. The visit appears under <Link href="/app/audit" className="underline underline-offset-2">Audit log</Link> as <span className="font-mono text-xs">link.accessed</span>. <Button type="button" size="sm" variant="ghost" onClick={() => router.refresh()}>Check again</Button></p>
  if (item.key === 'rule') {
    return (
      <div className="grid gap-2">
        <ActionForm action={async () => previewSampleRuleAction()}><SubmitButton size="sm" variant="secondary" pendingLabel="Counting">Preview: expire tmp/ after 24 hours</SubmitButton><Result /></ActionForm>
        <ActionForm action={async () => addSampleRuleAction()} onSuccess={() => router.refresh()}><SubmitButton size="sm" variant="secondary" pendingLabel="Adding" disabled={!list.firstBucket}>Add and turn on this rule</SubmitButton></ActionForm>
      </div>
    )
  }
  return (
    <ActionForm action={createSampleKeyAction} className="grid max-w-sm gap-3" onSuccess={() => router.refresh()}>
      <TextField name="name" label="Key name" defaultValue="My first key" maxLength={60} />
      <div><SubmitButton size="sm" variant="secondary" pendingLabel="Creating">Create API key</SubmitButton></div>
      <Result />
    </ActionForm>
  )
}

/** The six launch-checklist items. `interactive` shows the working controls (onboarding); otherwise it links to each section. */
export function ChecklistList({ list, devMail, interactive = false, unverified = false }: { list: Checklist; devMail?: boolean; interactive?: boolean; unverified?: boolean }): ReactNode {
  return (
    <ol className="divide-y divide-line">
      {list.items.map((i) => (
        <li key={i.key} className="flex gap-3 py-3.5 first:pt-0 last:pb-0">
          <StateIcon state={i.state} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <p className={cn('text-sm font-medium', i.state === 'done' ? 'text-ink-2' : 'text-ink')}>{i.title}</p>
              <span className="text-[13px] text-muted">{STATE_TEXT[i.state]}</span>
            </div>
            <p className="mt-0.5 text-sm text-ink-2">{i.description}</p>
            {i.note && <p className="mt-0.5 text-[13px] text-muted">{i.note}</p>}
            {i.state === 'todo' && (
              <div className="mt-2.5 grid gap-2">
                {i.note === 'Verify your email first.' && unverified && <ResendVerification devMail={devMail} />}
                {interactive && !(unverified && i.note === 'Verify your email first.') && <Tools item={i} list={list} />}
                {!interactive && i.href && <div><Link href={i.href} className={buttonClass('secondary', 'sm')}>Open</Link></div>}
              </div>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}
