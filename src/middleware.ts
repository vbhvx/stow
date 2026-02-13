import { NextResponse, type NextRequest } from 'next/server'

const dev = process.env.NODE_ENV !== 'production'
const PROTECTED = [/^\/app(\/|$)/, /^\/onboarding(\/|$)/]

function csp(nonce: string) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${dev ? ' ws: wss:' : ' https://*.sentry.io'}`,
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ')
}

/**
 * Edge middleware does only cheap, DB-free work: request id, CSP nonce, CSRF cookie, and a session-cookie
 * presence redirect. It never makes an authorization decision; real checks run in the Node runtime.
 */
export function middleware(req: NextRequest) {
  const requestId = req.headers.get('x-request-id') ?? crypto.randomUUID()
  const nonce = btoa(crypto.randomUUID())
  const headers = new Headers(req.headers)
  headers.set('x-request-id', requestId)
  headers.set('x-nonce', nonce)
  const policy = csp(nonce)
  headers.set('content-security-policy', policy)

  const sessionName = dev ? 'stow_session' : '__Host-stow_session'
  const { pathname, search } = req.nextUrl
  if (PROTECTED.some((r) => r.test(pathname)) && !req.cookies.get(sessionName)) {
    const url = req.nextUrl.clone()
    url.pathname = '/login'
    url.search = `?next=${encodeURIComponent(pathname + search)}`
    return NextResponse.redirect(url)
  }

  const res = NextResponse.next({ request: { headers } })
  res.headers.set('content-security-policy', policy)
  res.headers.set('x-request-id', requestId)
  if (!req.cookies.get('stow_csrf')) {
    // Double-submit token for cookie-authenticated REST mutations; readable by the console's fetch calls.
    res.cookies.set('stow_csrf', crypto.randomUUID().replaceAll('-', ''), { sameSite: 'lax', secure: !dev, path: '/' })
  }
  return res
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)'] }
