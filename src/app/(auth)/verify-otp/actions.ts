'use server'
import { redirect } from 'next/navigation'
import { applyThemePreference, getAuth } from '@/lib/server/session'
import { DomainError } from '@/lib/errors'
import { completeMfa, sendEmailOtp, type MfaMethod } from '@/modules/identity/mfa'
import type { ActionState } from '@/lib/server/actions'
import { act, field } from '@/app/_lib/act'
import { destinationFor } from '@/app/_lib/destination'

const METHODS: MfaMethod[] = ['totp', 'email', 'recovery']

export async function verifyOtpAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const auth = await getAuth()
    if (!auth) redirect('/login')
    const next = field(fd, 'next')
    if (!auth.session.mfaPending) redirect(await destinationFor(auth.user, next))
    const method = field(fd, 'method') as MfaMethod
    if (!METHODS.includes(method)) throw new DomainError('VALIDATION', 'Choose how you want to confirm.')
    const code = field(fd, 'code').trim()
    if (!code) throw new DomainError('VALIDATION', 'Enter your code.', { field: 'code' })
    await completeMfa(auth.user.id, auth.session.id, method, code)
    await applyThemePreference(auth.user)
    redirect(await destinationFor(auth.user, next))
  })
}

export async function sendEmailCodeAction(): Promise<ActionState> {
  return act(async () => {
    const auth = await getAuth()
    if (!auth || !auth.session.mfaPending) throw new DomainError('UNAUTHENTICATED', 'Log in again to get a code.')
    await sendEmailOtp(auth.user.id)
    return { ok: true, message: `We sent a 6-digit code to ${auth.user.email}. It works once for 10 minutes.` }
  })
}
