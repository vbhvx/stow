import { NextResponse, type NextRequest } from 'next/server'
import { env, isProd } from '@/lib/env'
import { safeEqual } from '@/lib/crypto'
import { unsign } from '@/lib/signed-cookie'
import { OAUTH_COOKIE } from '@/app/_lib/oauth-cookie'
import { isDomainError } from '@/lib/errors'
import { INVITE_COOKIE, SESSION_COOKIE, homeFor, safeNext } from '@/lib/server/session'
import { getUserById } from '@/modules/identity'
import { exchangeCode, enabledProviders, signInWithOAuth, type OAuthProvider } from '@/modules/identity/oauth'
import { previewInvitation } from '@/modules/workspaces'

export const dynamic = 'force-dynamic'

type Pending = { state: string; verifier: string; nonce: string; provider: string; next: string }

export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params
  if (!enabledProviders().includes(provider as OAuthProvider)) return NextResponse.json({ error: 'Unknown or unconfigured sign-in provider.' }, { status: 404 })
  const p = provider as OAuthProvider
  const to = (path: string) => NextResponse.redirect(new URL(path, env().APP_URL))
  const fail = (code = 'oauth') => {
    const r = to(`/login?error=${code}`)
    r.cookies.delete(OAUTH_COOKIE())
    return r
  }

  const q = req.nextUrl.searchParams
  const pending = unsign<Pending>(req.cookies.get(OAUTH_COOKIE())?.value)
  const state = q.get('state') ?? ''
  const code = q.get('code')
  if (q.get('error') || !code || !pending || pending.provider !== p || !state || !safeEqual(pending.state, state)) return fail()

  let result: Awaited<ReturnType<typeof signInWithOAuth>>
  try {
    const profile = await exchangeCode(p, code, pending.verifier, pending.nonce)
    result = await signInWithOAuth(profile, {
      ip: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || undefined,
      userAgent: req.headers.get('user-agent') ?? undefined,
      requestId: req.headers.get('x-request-id') ?? undefined,
    })
  } catch (e) {
    if (isDomainError(e) && e.code === 'EMAIL_NOT_VERIFIED') return fail('oauth_email')
    if (!isDomainError(e)) console.error('[oauth] callback failed', e)
    return fail()
  }

  const user = await getUserById(result.userId)
  const next = safeNext(pending.next, '')
  const mfaPending = !!user && (user.totpEnabled || user.emailOtpEnabled)
  let dest: string
  if (!user) dest = '/login?error=oauth'
  else if (mfaPending) dest = next ? `/verify-otp?next=${encodeURIComponent(next)}` : '/verify-otp'
  else {
    dest = result.isNew ? '/onboarding/profile' : next || (await homeFor(user))
    // A pending invitation the visitor was looking at takes priority over onboarding or home.
    const inv = unsign<{ token?: string }>(req.cookies.get(INVITE_COOKIE)?.value)
    if (inv?.token) {
      const preview = await previewInvitation(inv.token).catch(() => null)
      if (preview?.state === 'pending') dest = `/invite/${encodeURIComponent(inv.token)}`
    }
  }
  const res = to(dest)
  res.cookies.delete(OAUTH_COOKIE())
  res.cookies.set(SESSION_COOKIE(), result.sessionToken, { httpOnly: true, secure: isProd(), sameSite: 'lax', path: '/', maxAge: 30 * 86_400 })
  return res
}
