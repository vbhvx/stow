import { NextResponse, type NextRequest } from 'next/server'
import { isProd } from '@/lib/env'
import { sign } from '@/lib/signed-cookie'
import { safeNext } from '@/lib/server/session'
import { OAUTH_COOKIE } from '@/app/_lib/oauth-cookie'
import { authorizeUrl, enabledProviders, newPkce, type OAuthProvider } from '@/modules/identity/oauth'

export const dynamic = 'force-dynamic'

/** Begins Authorization Code + PKCE. State, verifier and nonce live in a 10-minute signed HttpOnly cookie. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params
  const enabled = enabledProviders()
  if (!enabled.includes(provider as OAuthProvider)) return NextResponse.json({ error: 'Unknown or unconfigured sign-in provider.' }, { status: 404 })
  const p = provider as OAuthProvider
  const next = safeNext(req.nextUrl.searchParams.get('next'), '')
  const pk = newPkce()
  const res = NextResponse.redirect(authorizeUrl(p, pk))
  res.cookies.set(OAUTH_COOKIE(), sign({ state: pk.state, verifier: pk.verifier, nonce: pk.nonce, provider: p, next }, 600), {
    httpOnly: true, secure: isProd(), sameSite: 'lax', path: '/', maxAge: 600,
  })
  return res
}
