import { open } from '@/lib/api/handler'
import { clientIp } from '@/lib/api/handler'
import { contentHeaders } from '@/lib/api/delivery'
import { rateLimit } from '@/lib/rate-limit'
import { DomainError } from '@/lib/errors'
import { redeemLink } from '@/modules/links'
import { inlineAllowed } from '@/modules/objects/keys'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Signed-link delivery. No account and no cookies: the signature is the credential. */
export const GET = open(async ({ req, params }) => {
  const ip = clientIp(req)
  const rl = await rateLimit('link-ip', ip ?? 'unknown', 600, 60)
  if (!rl.allowed) throw new DomainError('RATE_LIMITED', 'Too many requests.', { retryAfter: rl.resetSeconds })
  const r = await redeemLink(params.token!, { ip, userAgent: req.headers.get('user-agent') ?? undefined, range: req.headers.get('range') })
  const disposition = r.disposition === 'inline' && inlineAllowed(r.object.contentType) ? 'inline' : 'attachment'
  return new Response(r.stream, { status: r.partial ? 206 : 200, headers: contentHeaders(r, r.fileName, disposition) })
})
