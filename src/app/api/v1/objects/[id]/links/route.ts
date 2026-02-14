import { z } from 'zod'
import { api } from '@/lib/api/handler'
import { linkDto } from '@/lib/api/dto'
import { env } from '@/lib/env'
import { createLink, listLinks } from '@/modules/links'

const schema = z.strictObject({ ttl_seconds: z.number().int(), max_downloads: z.number().int().nullable().optional(), disposition: z.enum(['attachment', 'inline']).optional(), ip_allow: z.array(z.string()).optional(), label: z.string().nullable().optional() })

export const GET = api({}, async ({ ctx, params }) => ({ data: (await listLinks(ctx, { objectId: params.id! })).map((l) => linkDto(l)) }))

export const POST = api({ body: schema }, async ({ ctx, params, body }) => {
  const l = await createLink(ctx, params.id!, { ttlSeconds: body.ttl_seconds, maxDownloads: body.max_downloads, disposition: body.disposition, ipAllow: body.ip_allow, label: body.label })
  return Response.json({ id: l.id, url: `${env().APP_URL}${l.path}`, expires_at: l.expiresAt, max_downloads: l.maxDownloads }, { status: 201 })
})
