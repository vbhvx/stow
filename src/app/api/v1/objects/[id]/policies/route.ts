import { z } from 'zod'
import { api } from '@/lib/api/handler'
import { getObjectPolicy, setObjectPolicy } from '@/modules/policies'

const rule = z.strictObject({ effect: z.enum(['allow', 'deny']), principal_type: z.enum(['user', 'role', 'api_key', 'any']), principal_ref: z.string().optional(), actions: z.array(z.string()).min(1) })
const schema = z.strictObject({ access_mode: z.enum(['workspace', 'owner']), rules: z.array(rule).default([]) })

const out = (p: Awaited<ReturnType<typeof getObjectPolicy>>) => ({ access_mode: p.accessMode, rules: p.rules.map((r) => ({ id: r.id, effect: r.effect, principal_type: r.principalType, principal_ref: r.principalRef, actions: r.actions })) })

export const GET = api({}, async ({ ctx, params }) => out(await getObjectPolicy(ctx, params.id!)))

export const PUT = api({ body: schema }, async ({ ctx, params, body }) => {
  await setObjectPolicy(ctx, params.id!, { accessMode: body.access_mode, rules: body.rules.map((r) => ({ effect: r.effect, principalType: r.principal_type, principalRef: r.principal_ref, actions: r.actions })) })
  return Response.json(out(await getObjectPolicy(ctx, params.id!)))
})
