import { z } from 'zod'
import { api } from '@/lib/api/handler'
import { ruleDto } from '@/lib/api/dto'
import { deleteRule, getRule, updateRule } from '@/modules/lifecycle'

const patch = z.strictObject({ name: z.string().optional(), prefix: z.string().optional(), tag: z.string().nullable().optional(), min_age_seconds: z.number().int().optional(), since: z.enum(['created', 'last_access']).optional(), action: z.enum(['expire', 'mark_cold']).optional(), enabled: z.boolean().optional() })

export const GET = api({}, async ({ ctx, params }) => ruleDto(await getRule(ctx, params.id!)))

export const PATCH = api({ body: patch }, async ({ ctx, params, body }) =>
  Response.json(ruleDto(await updateRule(ctx, params.id!, { name: body.name, prefix: body.prefix, tag: body.tag, minAgeSeconds: body.min_age_seconds, since: body.since, action: body.action, enabled: body.enabled }))))

export const DELETE = api({}, async ({ ctx, params }) => {
  await deleteRule(ctx, params.id!)
  return new Response(null, { status: 204 })
})
