import { z } from 'zod'
import { api } from '@/lib/api/handler'
import { dryRun } from '@/modules/lifecycle'

const schema = z.strictObject({ bucket: z.string(), prefix: z.string().optional(), tag: z.string().nullable().optional(), min_age_seconds: z.number().int(), since: z.enum(['created', 'last_access']).optional(), action: z.enum(['expire', 'mark_cold']).optional() })

/** Dry run for rule parameters that are not saved yet. */
export const POST = api({ body: schema }, async ({ ctx, body }) => {
  const p = await dryRun(ctx, { draft: { bucket: body.bucket, prefix: body.prefix, tag: body.tag, minAgeSeconds: body.min_age_seconds, since: body.since, action: body.action } })
  return Response.json({ matched: p.matched, matched_bytes: p.matchedBytes, sample: p.sample.map((s) => ({ id: s.id, key: s.key, size_bytes: s.sizeBytes })) }, { status: 200 })
})
