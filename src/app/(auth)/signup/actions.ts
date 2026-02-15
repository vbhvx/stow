'use server'
import { redirect } from 'next/navigation'
import { getRequestMeta, safeNext, setSessionCookie } from '@/lib/server/session'
import { signup, getUserById } from '@/modules/identity'
import type { ActionState } from '@/lib/server/actions'
import { act, field } from '@/app/_lib/act'
import { destinationFor } from '@/app/_lib/destination'

export async function signupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const meta = await getRequestMeta()
    // A plan picked on the pricing page rides along; the account starts on Free and the chosen plan is offered in Billing.
    const { sessionToken, userId } = await signup({ email: field(fd, 'email'), password: field(fd, 'password'), displayName: field(fd, 'displayName'), plan: field(fd, 'plan') }, meta)
    await setSessionCookie(sessionToken)
    // Signed in straight away. A verification email was sent, but it does not block anything else.
    const user = await getUserById(userId)
    redirect(user ? await destinationFor(user, safeNext(field(fd, 'next'), '')) : '/onboarding/profile')
  })
}
