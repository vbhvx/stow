'use server'
import { redirect } from 'next/navigation'
import { clearSessionCookie } from '@/lib/server/session'
import { confirmCredential } from '@/modules/identity'
import { deactivateAccount, requestAccountDeletion } from '@/modules/identity/lifecycle'
import type { ActionState } from '@/lib/server/actions'
import { act, field } from '@/app/_lib/act'
import { authForAction } from '@/app/_lib/auth'

export async function deactivateAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { user } = await authForAction()
    await confirmCredential(user, field(fd, 'password'), 'confirm-destructive')
    await deactivateAccount(user.id)
    await clearSessionCookie()
    redirect('/login?notice=deactivated')
  })
}

export async function requestDeletionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { user } = await authForAction()
    await confirmCredential(user, field(fd, 'password'), 'confirm-destructive')
    await requestAccountDeletion(user.id, user.email)
    await clearSessionCookie()
    redirect('/login?notice=account-deleted')
  })
}
