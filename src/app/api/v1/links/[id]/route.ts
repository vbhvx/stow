import { api } from '@/lib/api/handler'
import { revokeLink } from '@/modules/links'

export const DELETE = api({}, async ({ ctx, params }) => {
  await revokeLink(ctx, params.id!)
  return new Response(null, { status: 204 })
})
