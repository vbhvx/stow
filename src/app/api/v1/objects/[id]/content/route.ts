import { api } from '@/lib/api/handler'
import { openObject } from '@/modules/objects'
import { inlineAllowed } from '@/modules/objects/keys'
import { contentHeaders } from '@/lib/api/delivery'

export const runtime = 'nodejs'

/** Authenticated download. Bytes stream from the storage provider through this route (no presigned redirect exists for a disk store). */
export const GET = api({ limit: 'read' }, async ({ ctx, params, req }) => {
  const o = await openObject(ctx, params.id!, req.headers.get('range'))
  const name = o.object.key.slice(o.object.key.lastIndexOf('/') + 1)
  return new Response(o.stream, { status: o.partial ? 206 : 200, headers: contentHeaders(o, name, inlineAllowed(o.object.contentType) && req.nextUrl.searchParams.get('disposition') === 'inline' ? 'inline' : 'attachment') })
})
