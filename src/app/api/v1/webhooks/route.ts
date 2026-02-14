import { z } from 'zod'
import { api } from '@/lib/api/handler'
import { endpointDto } from '@/lib/api/dto'
import { createEndpoint, listEndpoints } from '@/modules/webhooks'

const schema = z.strictObject({ url: z.string(), events: z.array(z.string()) })

export const GET = api({}, async ({ ctx }) => ({ data: (await listEndpoints(ctx)).map(endpointDto) }))

/** The signing secret is shown once, in this response. */
export const POST = api({ body: schema }, async ({ ctx, body }) => {
  const e = await createEndpoint(ctx, body)
  return Response.json({ id: e.id, secret: e.secret }, { status: 201 })
})
