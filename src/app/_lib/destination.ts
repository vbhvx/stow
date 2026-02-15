import 'server-only'
import { cookies } from 'next/headers'
import { homeFor, INVITE_COOKIE, safeNext } from '@/lib/server/session'
import { unsign } from '@/lib/signed-cookie'
import { previewInvitation } from '@/modules/workspaces'
import type { User } from '@/modules/identity'

/**
 * Where to send someone who just proved who they are (login, MFA, email verification):
 * a pending invitation they were looking at, then a validated ?next=, then their usual home.
 */
export async function destinationFor(user: User, next?: string | null): Promise<string> {
  const token = unsign<{ token?: string }>((await cookies()).get(INVITE_COOKIE)?.value)?.token
  if (token) {
    const p = await previewInvitation(token).catch(() => null)
    if (p?.state === 'pending') return `/invite/${encodeURIComponent(token)}`
  }
  const n = safeNext(next, '')
  if (n && user.onboardingDone) return n
  return homeFor(user)
}
