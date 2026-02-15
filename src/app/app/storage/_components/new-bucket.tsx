'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogTrigger } from '@/components/ui/dialog'
import { ActionForm, FormMessage, SelectField, SubmitButton, TextField } from '@/components/ui/form'
import { createBucketAction } from '../actions'

export function BucketFields({ defaults }: { defaults?: { visibility?: string; mime?: string; maxMb?: string; ttlDays?: string } }) {
  return (
    <>
      <SelectField name="visibility" label="Who can read" defaultValue={defaults?.visibility ?? 'private'}
        hint="Private needs a signed link or a key. Public read lets anyone fetch objects by URL, so keep it for assets you already publish.">
        <option value="private">Private (recommended)</option>
        <option value="public_read">Public read</option>
      </SelectField>
      <TextField name="mime" label="Allowed content types" optional defaultValue={defaults?.mime ?? ''} placeholder="image/*, application/pdf" hint="Separate with commas. Leave empty to accept anything. Uploads are checked against the file's real bytes." />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="maxMb" label="Largest object (MB)" optional type="number" min={0.001} step="any" defaultValue={defaults?.maxMb ?? ''} hint="Never above your plan's limit." />
        <TextField name="ttlDays" label="Delete after (days)" optional type="number" min={0.001} step="any" defaultValue={defaults?.ttlDays ?? ''} hint="A default expiry for every new object." />
      </div>
    </>
  )
}

export function NewBucket({ initiallyOpen, canCreate }: { initiallyOpen?: boolean; canCreate: boolean }) {
  const [open, setOpen] = useState(!!initiallyOpen && canCreate)
  if (!canCreate) return null
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button>New bucket</Button></DialogTrigger>
      <DialogContent title="New bucket" description="A bucket is a named container with its own access rules and size and type limits.">
        <ActionForm action={createBucketAction} className="grid gap-4">
          <TextField name="slug" label="Name" required defaultValue="my-first-bucket" autoComplete="off" autoCapitalize="none" spellCheck={false} hint="3 to 63 lowercase letters, numbers and hyphens. It cannot be changed from another workspace's names." />
          <BucketFields />
          <FormMessage />
          <div className="flex justify-end gap-2">
            <DialogClose asChild><Button type="button" variant="secondary">Cancel</Button></DialogClose>
            <SubmitButton pendingLabel="Creating">Create bucket</SubmitButton>
          </div>
        </ActionForm>
      </DialogContent>
    </Dialog>
  )
}
