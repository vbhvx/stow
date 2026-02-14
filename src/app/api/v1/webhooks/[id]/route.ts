import { z } from 'zod'
import { api } from '@/lib/api/handler'
import { deleteEndpoint, updateEndpoint } from '@/modules/webhooks'

const patch = z.strictObject({ url: z.string().optional(), events: z.array(z.string()).optional(), enabled: z.boolean().optional() })

export const PATCH = api({ body: patch }, async ({ ctx, params, body }) => {
  await updateEndpoint(ctx, params.id!, body)
  return Response.json({ ok: true })
})

export const DELETE = api({}, async ({ ctx, params }) => {
  await deleteEndpoint(ctx, params.id!)
  return new Response(null, { status: 204 })
})
