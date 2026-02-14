import { z } from 'zod'
import { api } from '@/lib/api/handler'
import { keyDto } from '@/lib/api/dto'
import { createKey, listKeys } from '@/modules/apikeys'

const schema = z.strictObject({ name: z.string(), permission: z.enum(['read', 'write', 'admin']), bucket_ids: z.array(z.string()).optional(), expires_in_days: z.number().int().nullable().optional() })

export const GET = api({}, async ({ ctx }) => ({ data: (await listKeys(ctx)).map(keyDto) }))

/** The secret is shown once, in this response. */
export const POST = api({ body: schema }, async ({ ctx, body }) => {
  const k = await createKey(ctx, { name: body.name, permission: body.permission, bucketIds: body.bucket_ids, expiresInDays: body.expires_in_days })
  return Response.json({ id: k.id, key: k.key, prefix: k.prefix }, { status: 201 })
})
