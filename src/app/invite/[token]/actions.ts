'use server'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { clearSessionCookie, getAuth, getRequestMeta, WORKSPACE_COOKIE } from '@/lib/server/session'
import { DomainError, isDomainError } from '@/lib/errors'
import { acceptInvitation, previewInvitation } from '@/modules/workspaces'
import type { ActionState } from '@/lib/server/actions'
import { act } from '@/app/_lib/act'
import { clearInviteCookie, setInviteCookie } from '@/app/_lib/invite-cookie'

/** Plain-language versions of the service errors this page can hit. */
function friendlyInviteError(e: unknown): never {
  if (!isDomainError(e)) throw e
  const m: Partial<Record<string, string>> = {
    PLAN_LIMIT: 'This workspace has no free seats. Ask an admin to free one or upgrade the plan, then open this link again.',
    TOKEN_INVALID: 'This invitation is not valid any more. It may have been withdrawn. Ask for a new one.',
    TOKEN_EXPIRED: 'This invitation has expired. Ask an admin to send a new one.',
    TOKEN_USED: 'This invitation has already been used.',
    CONFLICT: 'You are already a member of this organization.',
    EMAIL_NOT_VERIFIED: 'Confirm your email address first, then open this link again.',
  }
  throw new DomainError(e.code, m[e.code] ?? e.message, e.extra)
}

/** Remembers the invitation in a 10-minute signed cookie, then sends the visitor to log in or sign up. */
export async function startInviteAction(token: string, mode: 'login' | 'signup'): Promise<void> {
  const p = await previewInvitation(token).catch(() => null)
  if (!p || p.state !== 'pending') redirect(`/invite/${encodeURIComponent(token)}`)
  await setInviteCookie(token)
  const next = encodeURIComponent(`/invite/${token}`)
  redirect(`/${mode === 'login' ? 'login' : 'signup'}?next=${next}&email=${encodeURIComponent(p.email)}`)
}

/** For someone signed in as the wrong person: sign out, keep the invitation, go to login with the right address. */
export async function switchAccountAction(token: string): Promise<void> {
  const p = await previewInvitation(token).catch(() => null)
  await clearSessionCookie()
  if (!p || p.state !== 'pending') redirect(`/invite/${encodeURIComponent(token)}`)
  await setInviteCookie(token)
  redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}&email=${encodeURIComponent(p.email)}`)
}

export async function acceptInviteAction(token: string, _: ActionState, __: FormData): Promise<ActionState> {
  return act(async () => {
    const auth = await getAuth()
    if (!auth || auth.session.mfaPending) redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}`)
    const meta = await getRequestMeta()
    void meta
    let id: string
    try { id = (await acceptInvitation(auth.user, token)).workspaceId } catch (e) { friendlyInviteError(e) }
    await clearInviteCookie()
    ;(await cookies()).set(WORKSPACE_COOKIE, id, { path: '/', sameSite: 'lax', httpOnly: true })
    redirect('/app')
  })
}
