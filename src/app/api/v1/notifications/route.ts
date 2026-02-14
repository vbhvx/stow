import { api } from '@/lib/api/handler'
import { notificationDto } from '@/lib/api/dto'
import { DomainError } from '@/lib/errors'
import { listNotifications } from '@/modules/notifications'

export const GET = api({}, async ({ ctx, userId }) => {
  if (!userId) throw new DomainError('FORBIDDEN', 'Notifications belong to people, not API keys.')
  return { data: (await listNotifications(userId, ctx.workspaceId)).map(notificationDto) }
})
