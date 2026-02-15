'use server'
import { getAuth, getRequestMeta } from '@/lib/server/session'
import { run, raw, type ActionState } from '@/lib/server/actions'
import { DomainError } from '@/lib/errors'
import { reauthenticate } from '@/modules/identity'
import { sendEmailOtp } from '@/modules/identity/mfa'

/** Confirms identity again (password, or an emailed code for accounts without one) for 10 minutes. */
export async function reauthAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const auth = await getAuth()
    if (!auth) throw new DomainError('UNAUTHENTICATED', 'Sign in again.')
    await getRequestMeta()
    await reauthenticate(auth.user, auth.session.id, raw(fd, 'credential'))
    return { ok: true, message: 'Confirmed.' }
  })
}

export async function sendReauthCodeAction(): Promise<ActionState> {
  return run(async () => {
    const auth = await getAuth()
    if (!auth) throw new DomainError('UNAUTHENTICATED', 'Sign in again.')
    await sendEmailOtp(auth.user.id)
    return { ok: true, message: 'We emailed you a code.' }
  })
}
