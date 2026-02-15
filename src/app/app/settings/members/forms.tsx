'use client'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm'
import { CopyButton } from '@/components/ui/copy-button'
import { ActionForm, FormMessage, SelectField, SubmitButton, TextField, useFormResult } from '@/components/ui/form'
import { changeRoleAction, inviteAction, removeMemberAction, revokeInvitationAction } from './actions'

function InviteResult() {
  const r = useFormResult()
  const link = (r?.data as { link?: string } | undefined)?.link
  if (!r?.ok) return <FormMessage />
  return <div className="grid gap-2 rounded-lg bg-ok-soft p-3"><p role="status" className="text-sm font-medium text-ok">{r.message}</p>{link && <div className="flex flex-wrap items-center gap-2"><code className="break-all font-mono text-xs">{link}</code><CopyButton value={link} label="Copy invite link" /></div>}</div>
}

export function InviteForm() {
  return (
    <ActionForm action={inviteAction} className="grid max-w-xl gap-4 sm:grid-cols-[1fr_auto_auto] sm:items-end" resetOnSuccess>
      <TextField name="email" label="Email address" type="email" required autoComplete="off" />
      <SelectField name="role" label="Role" defaultValue="member"><option value="admin">Admin</option><option value="member">Member</option><option value="viewer">Viewer</option></SelectField>
      <SubmitButton pendingLabel="Inviting">Send invitation</SubmitButton>
      <div className="sm:col-span-3"><InviteResult /></div>
    </ActionForm>
  )
}

export function RoleSelect({ userId, role, isOwnerActor }: { userId: string; role: string; isOwnerActor: boolean }) {
  const router = useRouter()
  return (
    <ActionForm action={changeRoleAction.bind(null, userId)} className="flex items-center gap-2" onSuccess={() => router.refresh()} toastOnSuccess>
      <label className="sr-only" htmlFor={`role-${userId}`}>Role</label>
      <select id={`role-${userId}`} name="role" defaultValue={role} className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-sm">
        {isOwnerActor && <option value="owner">Owner</option>}<option value="admin">Admin</option><option value="member">Member</option><option value="viewer">Viewer</option>
      </select>
      <SubmitButton size="sm" variant="secondary" pendingLabel="Saving">Save</SubmitButton>
    </ActionForm>
  )
}

export function RemoveMember({ userId, name, self }: { userId: string; name: string; self: boolean }) {
  return <ConfirmAction trigger={<Button size="sm" variant="ghost">{self ? 'Leave' : 'Remove'}</Button>} title={self ? 'Leave this workspace?' : `Remove ${name}?`} description={self ? 'You lose access, and API keys you made here are revoked.' : 'They lose access at once, and API keys they made are revoked.'} submitLabel={self ? 'Leave workspace' : 'Remove'} action={removeMemberAction.bind(null, userId)} />
}

export function WithdrawInvitation({ id }: { id: string }) {
  const router = useRouter()
  return <ActionForm action={revokeInvitationAction.bind(null, id)} onSuccess={() => router.refresh()}><SubmitButton size="sm" variant="ghost" pendingLabel="Withdrawing">Withdraw</SubmitButton></ActionForm>
}
