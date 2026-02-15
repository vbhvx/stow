'use server'
import { getAuth } from '@/lib/server/session'
import { run, type ActionState } from '@/lib/server/actions'
import { resendVerification } from '@/modules/identity'

/** Backs the "Resend email" button in the verification banner. */
export async function resendVerificationAction(): Promise<ActionState> {
  return run(async () => {
    const auth = await getAuth()
    if (!auth) return { ok: false, error: 'Sign in again.' }
    if (auth.user.emailVerified) return { ok: true, message: 'Your email is already verified.' }
    await resendVerification(auth.user.id)
    return { ok: true, message: 'Verification email sent. Check your inbox.' }
  })
}
