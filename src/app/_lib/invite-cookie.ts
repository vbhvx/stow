import 'server-only'
import { cookies } from 'next/headers'
import { isProd } from '@/lib/env'
import { sign } from '@/lib/signed-cookie'
import { INVITE_COOKIE } from '@/lib/server/session'

/** An invitation token waiting for the visitor to sign in or sign up. Lives 10 minutes. */
export async function setInviteCookie(token: string) {
  const jar = await cookies()
  jar.set(INVITE_COOKIE, sign({ token }, 600), { httpOnly: true, secure: isProd(), sameSite: 'lax', path: '/', maxAge: 600 })
}

export async function clearInviteCookie() {
  const jar = await cookies()
  jar.delete(INVITE_COOKIE)
}
