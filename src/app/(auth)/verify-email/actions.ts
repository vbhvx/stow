'use server'
import { getAuth } from '@/lib/server/session'
import { DomainError } from '@/lib/errors'
import { resendVerification } from '@/modules/identity'
import type { ActionState } from '@/lib/server/actions'
import { act } from '@/app/_lib/act'

export async function resendVerificationAction(): Promise<ActionState> {
  return act(async () => {
    const auth = await getAuth()
    if (!auth) throw new DomainError('UNAUTHENTICATED', 'Log in again to resend the email.')
    await resendVerification(auth.user.id)
    return { ok: true, message: 'We sent a new link. The older one no longer works.' }
  })
}
