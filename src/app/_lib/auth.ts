import 'server-only'
import { redirect } from 'next/navigation'
import { getAuth } from '@/lib/server/session'
import { DomainError } from '@/lib/errors'

/** For server actions on person-level pages: signed in and past the code prompt. */
export async function authForAction(opts: { allowUnverified?: boolean } = {}) {
  const auth = await getAuth()
  if (!auth) redirect('/login')
  if (auth.session.mfaPending) redirect('/verify-otp')
  if (!auth.user.emailVerified && !opts.allowUnverified) throw new DomainError('EMAIL_NOT_VERIFIED', 'Confirm your email address first.')
  return auth
}
