import { z } from 'zod'
import { api } from '@/lib/api/handler'
import { objectDto } from '@/lib/api/dto'
import { deleteObject, getObject, updateObject } from '@/modules/objects'

const patch = z.strictObject({ metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(), tags: z.array(z.string()).optional(), expires_at: z.string().nullable().optional() })

export const GET = api({}, async ({ ctx, params }) => {
  const o = await getObject(ctx, params.id!)
  return Response.json(objectDto(o), { headers: { etag: `"${o.version}"` } })
})

/** `If-Match: "<version>"` makes the update conditional; a stale tag answers 412. */
export const PATCH = api({ body: patch }, async ({ ctx, params, body, req }) => {
  const m = /^"?(\d+)"?$/.exec(req.headers.get('if-match') ?? '')
  const o = await updateObject(ctx, params.id!, { metadata: body.metadata, tags: body.tags, expiresAt: body.expires_at }, { ifVersion: m ? Number(m[1]) : undefined })
  return Response.json(objectDto(o), { headers: { etag: `"${o.version}"` } })
})

export const DELETE = api({}, async ({ ctx, params }) => {
  await deleteObject(ctx, params.id!)
  return new Response(null, { status: 204 })
})
