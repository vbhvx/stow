import { api } from '@/lib/api/handler'
import { DomainError } from '@/lib/errors'
import { markAllRead } from '@/modules/notifications'

export const POST = api({}, async ({ ctx, userId }) => {
  if (!userId) throw new DomainError('FORBIDDEN', 'Notifications belong to people, not API keys.')
  await markAllRead(userId, ctx.workspaceId)
  return Response.json({ ok: true }, { status: 200 })
})
