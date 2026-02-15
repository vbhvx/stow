'use server'
import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { DomainError } from '@/lib/errors'
import { WORKSPACE_COOKIE } from '@/lib/server/session'
import { confirmCredential } from '@/modules/identity'
import { deleteWorkspace, renameWorkspace, rotateSigningKey } from '@/modules/workspaces'
import type { ActionState } from '@/lib/server/actions'
import { field, wact } from '@/app/_lib/act'

export async function renameWorkspaceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await renameWorkspace(ctx, field(fd, 'name')); revalidatePath('/app', 'layout'); return { ok: true, message: 'Workspace renamed.' } })
}

export async function rotateKeyAction(_: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await rotateSigningKey(ctx); return { ok: true, message: 'New links are signed with a new key. Existing links keep working until they expire.' } })
}

export async function deleteWorkspaceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx, user }) => {
    if (field(fd, 'confirm') !== ctx.name) throw new DomainError('VALIDATION', `Type ${ctx.name} to confirm.`, { field: 'confirm' })
    await confirmCredential(user, field(fd, 'password'), 'confirm-destructive')
    await deleteWorkspace(ctx)
    ;(await cookies()).delete(WORKSPACE_COOKIE)
    redirect('/app')
  })
}
