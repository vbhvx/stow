'use server'
import { revalidatePath } from 'next/cache'
import { DomainError } from '@/lib/errors'
import { unlinkAccount } from '@/modules/identity/oauth'
import type { ActionState } from '@/lib/server/actions'
import { act } from '@/app/_lib/act'
import { authForAction } from '@/app/_lib/auth'

export async function disconnectAction(provider: string, _: ActionState, __: FormData): Promise<ActionState> {
  return act(async () => {
    if (provider !== 'google' && provider !== 'github') throw new DomainError('VALIDATION', 'Unknown provider.')
    const { user } = await authForAction()
    await unlinkAccount(user.id, provider)
    revalidatePath('/app/settings/connected')
    return { ok: true, message: `${provider === 'google' ? 'Google' : 'GitHub'} disconnected.` }
  })
}
