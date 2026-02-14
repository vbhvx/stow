import { api } from '@/lib/api/handler'
import { revokeKey } from '@/modules/apikeys'

export const DELETE = api({}, async ({ ctx, params }) => {
  await revokeKey(ctx, params.id!)
  return new Response(null, { status: 204 })
})
