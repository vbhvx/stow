import { z } from 'zod'
import { api } from '@/lib/api/handler'
import { ruleDto } from '@/lib/api/dto'
import { createRule, listRules } from '@/modules/lifecycle'

const ruleSchema = z.strictObject({
  name: z.string(), bucket: z.string(), prefix: z.string().optional(), tag: z.string().nullable().optional(), min_age_seconds: z.number().int(),
  since: z.enum(['created', 'last_access']).optional(), action: z.enum(['expire', 'mark_cold']).optional(), enabled: z.boolean().optional(),
})

export const GET = api({}, async ({ ctx }) => ({ data: (await listRules(ctx)).map(ruleDto) }))

export const POST = api({ body: ruleSchema }, async ({ ctx, body }) =>
  ruleDto(await createRule(ctx, { name: body.name, bucket: body.bucket, prefix: body.prefix, tag: body.tag, minAgeSeconds: body.min_age_seconds, since: body.since, action: body.action, enabled: body.enabled })))
