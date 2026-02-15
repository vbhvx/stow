import type { Metadata } from 'next'
import { EmptyState, PageHeader, Surface } from '@/components/ui/surface'
import { SubmitButton, ActionForm } from '@/components/ui/form'
import { requireWorkspace } from '@/lib/server/session'
import { cn, timeAgo } from '@/lib/utils'
import { listNotifications } from '@/modules/notifications'
import { markAllReadAction } from './actions'

export const metadata: Metadata = { title: 'Notifications' }

export default async function NotificationsPage() {
  const { user, ctx } = await requireWorkspace('/app/notifications')
  const items = await listNotifications(user.id, ctx.workspaceId, 100)
  const unread = items.filter((n) => !n.read).length
  return (
    <>
      <PageHeader title="Notifications" description="Quota thresholds, objects that expired, missing bytes and plan changes. The bell in the top bar refreshes every 20 seconds."
        actions={unread > 0 ? <ActionForm action={async () => markAllReadAction()} toastOnSuccess><SubmitButton variant="secondary" pendingLabel="Marking">Mark all read ({unread})</SubmitButton></ActionForm> : undefined} />
      {items.length === 0 ? <EmptyState title="Nothing yet" description="When a workspace reaches 80% or 100% of a quota, or objects expire, it shows up here." /> : (
        <Surface>
          <ul className="divide-y divide-line">
            {items.map((n) => (
              <li key={n.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3.5">
                <div className="min-w-0">
                  <p className={cn('text-sm', n.read ? 'text-ink-2' : 'font-semibold text-ink')}>{!n.read && <span className="sr-only">Unread. </span>}{n.title}</p>
                  {n.body && <p className="mt-0.5 break-words text-sm text-ink-2">{n.body}</p>}
                </div>
                <time className="tnum shrink-0 text-[13px] text-muted" dateTime={n.createdAt.toISOString()}>{timeAgo(n.createdAt)}</time>
              </li>
            ))}
          </ul>
        </Surface>
      )}
    </>
  )
}
