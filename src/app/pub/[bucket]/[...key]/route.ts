import { open } from '@/lib/api/handler'
import { contentHeaders } from '@/lib/api/delivery'
import { openPublic } from '@/modules/objects/public'
import { inlineAllowed } from '@/modules/objects/keys'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Anonymous reads from public_read buckets. Types a browser could execute are always sent as attachments. */
export const GET = open(async ({ req, params }) => {
  const key = (params.key as unknown as string[]).map(decodeURIComponent).join('/')
  const r = await openPublic(params.bucket!, key, req.headers.get('range'))
  const name = key.slice(key.lastIndexOf('/') + 1)
  return new Response(r.stream, { status: r.partial ? 206 : 200, headers: { ...contentHeaders(r, name, inlineAllowed(r.object.contentType) ? 'inline' : 'attachment'), 'cache-control': 'public, max-age=60' } })
})
