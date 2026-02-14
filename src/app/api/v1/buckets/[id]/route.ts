import { z } from 'zod'
import { api } from '@/lib/api/handler'
import { bucketDto } from '@/lib/api/dto'
import { deleteBucket, getBucket, updateBucket } from '@/modules/buckets'

const patch = z.strictObject({
  name: z.string().optional(), visibility: z.enum(['private', 'public_read']).optional(), max_object_bytes: z.number().int().positive().nullable().optional(),
  allowed_mime: z.array(z.string()).optional(), default_ttl_seconds: z.number().int().positive().nullable().optional(),
})

export const GET = api({}, async ({ ctx, params }) => bucketDto(await getBucket(ctx, params.id!)))

export const PATCH = api({ body: patch }, async ({ ctx, params, body }) => {
  const p: Record<string, unknown> = {}
  if (body.name !== undefined) p.slug = body.name
  if (body.visibility !== undefined) p.visibility = body.visibility
  if ('max_object_bytes' in body) p.maxObjectBytes = body.max_object_bytes
  if (body.allowed_mime !== undefined) p.allowedMime = body.allowed_mime
  if ('default_ttl_seconds' in body) p.defaultTtlSeconds = body.default_ttl_seconds
  return bucketDto(await updateBucket(ctx, params.id!, p))
})

export const DELETE = api({}, async ({ ctx, params, req }) => {
  await deleteBucket(ctx, params.id!, { force: req.nextUrl.searchParams.get('force') === 'true' })
  return new Response(null, { status: 204 })
})
