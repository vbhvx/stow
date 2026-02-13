import { newId } from '@/lib/ids'
import { tx as withDb } from '@/lib/db'
import type { NotifyPayload } from '../outbox'

export interface NotificationRow { id: string; kind: string; title: string; body: string | null; read: boolean; createdAt: Date; data: Record<string, unknown> }

/** Resolves the audience and writes one notification per recipient. Respects each user's notification preferences for usage alerts. */
export async function deliverNotification(p: NotifyPayload) {
  await withDb(async (tx) => {
    let users = p.userIds ?? []
    if (p.audience) {
      const min = p.audience === 'owners' ? ['owner'] : p.audience === 'admins' ? ['owner', 'admin'] : ['owner', 'admin', 'member']
      users = (await tx.rows<{ user_id: string }>(`SELECT user_id FROM memberships WHERE workspace_id = $1 AND role = ANY($2)`, [p.workspaceId, min])).map((r) => r.user_id)
    }
    for (const userId of new Set(users)) {
      const pref = await tx.one<{ preferences: any }>(`SELECT preferences FROM users WHERE id = $1`, [userId])
      if (p.kind === 'quota' && pref?.preferences?.notifications?.usageAlerts === false) continue
      await tx.query(`INSERT INTO notifications (id, workspace_id, user_id, kind, title, body, payload) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [newId('ntf'), p.workspaceId, userId, p.kind, p.title, p.body ?? null, JSON.stringify(p.data ?? {})])
    }
  })
}

export async function listNotifications(userId: string, workspaceId: string, limit = 50): Promise<NotificationRow[]> {
  const rows = await withDb((tx) => tx.rows<any>(`SELECT * FROM notifications WHERE user_id = $1 AND (workspace_id = $2 OR workspace_id IS NULL) ORDER BY created_at DESC LIMIT $3`, [userId, workspaceId, limit]), { readOnly: true })
  return rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, read: !!r.read_at, createdAt: r.created_at, data: r.payload }))
}

export async function unreadCount(userId: string, workspaceId: string): Promise<number> {
  const r = await withDb((tx) => tx.one<{ n: number }>(`SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND (workspace_id = $2 OR workspace_id IS NULL) AND read_at IS NULL`, [userId, workspaceId]), { readOnly: true })
  return r?.n ?? 0
}

export async function markAllRead(userId: string, workspaceId: string) {
  await withDb((tx) => tx.query(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND (workspace_id = $2 OR workspace_id IS NULL) AND read_at IS NULL`, [userId, workspaceId]))
}
