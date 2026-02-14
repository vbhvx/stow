import { api } from '@/lib/api/handler'
import { sendTest } from '@/modules/webhooks'

export const POST = api({}, async ({ ctx, params }) => {
  await sendTest(ctx, params.id!)
  return Response.json({ queued: true }, { status: 202 })
})
