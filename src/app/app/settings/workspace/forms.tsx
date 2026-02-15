'use client'
import { Button } from '@/components/ui/button'
import { ConfirmAction, ConfirmDestructive } from '@/components/ui/confirm'
import { ActionForm, FormMessage, SubmitButton, TextField } from '@/components/ui/form'
import { deleteWorkspaceAction, renameWorkspaceAction, rotateKeyAction } from './actions'

export function RenameForm({ name }: { name: string }) {
  return (
    <ActionForm action={renameWorkspaceAction} className="grid max-w-md gap-4" toastOnSuccess>
      <TextField name="name" label="Workspace name" defaultValue={name} required maxLength={80} /><FormMessage />
      <div><SubmitButton pendingLabel="Saving">Save name</SubmitButton></div>
    </ActionForm>
  )
}

export function RotateKey() {
  return <ConfirmAction tone="primary" trigger={<Button variant="secondary">Rotate signing key</Button>} title="Rotate the signing key?" description="New links are signed with a fresh key. Links already handed out keep working until they expire or are revoked." submitLabel="Rotate" action={rotateKeyAction} />
}

export function DeleteWorkspace({ name, hasPassword }: { name: string; hasPassword: boolean }) {
  return (
    <ConfirmDestructive trigger={<Button variant="danger">Delete workspace</Button>} title={`Delete ${name}?`}
      description="This permanently removes the workspace, every bucket and object (including the stored bytes), all links, keys and webhooks. It cannot be undone."
      confirmValue={name} passwordLabel={hasPassword ? 'Confirm with your password' : 'Enter the emailed code'} submitLabel="Delete everything" action={deleteWorkspaceAction} />
  )
}
