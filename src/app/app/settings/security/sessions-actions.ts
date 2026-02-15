'use server'
import { revalidatePath } from 'next/cache'
import { DomainError } from '@/lib/errors'
import { revokeOtherSessions, revokeSession } from '@/modules/identity'
import type { ActionState } from '@/lib/server/actions'
import { act } from '@/app/_lib/act'
import { authForAction } from '@/app/_lib/auth'

export async function revokeSessionAction(sessionId: string, _: ActionState, __: FormData): Promise<ActionState> {
  return act(async () => {
    const { user, session } = await authForAction()
    if (sessionId === session.id) throw new DomainError('VALIDATION', 'This is the device you are using. Log out from the account menu instead.')
    await revokeSession(user.id, sessionId)
    revalidatePath('/app/settings/security')
    return { ok: true, message: 'That device is signed out.' }
  })
}

export async function revokeOthersAction(_: ActionState, __: FormData): Promise<ActionState> {
  return act(async () => {
    const { user, session } = await authForAction()
    await revokeOtherSessions(user.id, session.id)
    revalidatePath('/app/settings/security')
    return { ok: true, message: 'All other devices are signed out.' }
  })
}
