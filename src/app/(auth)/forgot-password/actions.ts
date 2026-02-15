'use server'
import { getRequestMeta } from '@/lib/server/session'
import { DomainError } from '@/lib/errors'
import { requestPasswordReset } from '@/modules/identity'
import type { ActionState } from '@/lib/server/actions'
import { act, field } from '@/app/_lib/act'

const FORGOT_CONFIRMATION = 'If an account exists for that address, we sent a link. It works once and expires in 30 minutes.'

export async function forgotPasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const email = field(fd, 'email').trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new DomainError('VALIDATION', 'Enter a valid email address.', { field: 'email' })
    await requestPasswordReset(email, await getRequestMeta())
    // The same answer whether or not the address has an account.
    return { ok: true, message: FORGOT_CONFIRMATION }
  })
}
