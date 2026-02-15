'use server'
import { redirect } from 'next/navigation'
import { applyThemePreference, getRequestMeta, safeNext, setSessionCookie } from '@/lib/server/session'
import { login, getUserById } from '@/modules/identity'
import { DomainError } from '@/lib/errors'
import type { ActionState } from '@/lib/server/actions'
import { act, field } from '@/app/_lib/act'
import { destinationFor } from '@/app/_lib/destination'

export async function loginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const meta = await getRequestMeta()
    const next = safeNext(field(fd, 'next'), '')
    const r = await login({ email: field(fd, 'email'), password: field(fd, 'password'), reactivate: field(fd, 'reactivate') === '1' }, meta)
    await setSessionCookie(r.sessionToken)
    if (r.outcome === 'mfa_required') redirect(next ? `/verify-otp?next=${encodeURIComponent(next)}` : '/verify-otp')
    const user = await getUserById(r.userId)
    if (!user) throw new DomainError('UNAUTHENTICATED', 'Email or password is incorrect.')
    await applyThemePreference(user)
    redirect(await destinationFor(user, next))
  })
}
