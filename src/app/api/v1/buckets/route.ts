import { z } from 'zod'
import { api } from '@/lib/api/handler'
import { bucketDto } from '@/lib/api/dto'
import { createBucket, listBuckets } from '@/modules/buckets'

const schema = z.strictObject({
  name: z.string(), visibility: z.enum(['private', 'public_read']).optional(), max_object_bytes: z.number().int().positive().nullable().optional(),
  allowed_mime: z.array(z.string()).optional(), default_ttl_seconds: z.number().int().positive().nullable().optional(),
})

export const GET = api({}, async ({ ctx }) => ({ data: (await listBuckets(ctx)).map(bucketDto) }))

export const POST = api({ body: schema }, async ({ ctx, body }) =>
  bucketDto(await createBucket(ctx, { slug: body.name, visibility: body.visibility, maxObjectBytes: body.max_object_bytes, allowedMime: body.allowed_mime, defaultTtlSeconds: body.default_ttl_seconds })))
