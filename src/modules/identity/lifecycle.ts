import { tx as withDb } from '@/lib/db'
import { DomainError } from '@/lib/errors'
import { append } from '@/modules/audit'
import { enqueue, drainSoon } from '@/modules/outbox'
import { purgeWorkspace, suspendOwnedWorkspaces } from '@/modules/workspaces'
import { revokeAllSessions } from './index'
import { accountDeletionMail } from './mail'

/**
 * Deactivation keeps all data. Workspaces this person solely owns are suspended, which stops their API keys and signed links
 * until the person logs in again and reactivates.
 */
export async function deactivateAccount(userId: string) {
  await withDb(async (tx) => {
    await tx.query(`UPDATE users SET status = 'deactivated', deactivated_at = now() WHERE id = $1 AND status = 'active'`, [userId])
    await suspendOwnedWorkspaces(tx, userId)
    await revokeAllSessions(tx, userId)
    await append(tx, { actorUserId: userId, action: 'account.deactivated' })
  })
}

export interface DeletionPlan {
  /** Workspaces where you are the only member: deleted with you, with their buckets, objects, links and keys. */
  willDelete: { id: string; name: string }[]
  /** Workspaces where you are the only owner but others remain: ownership must move first. */
  blocked: { id: string; name: string; members: number }[]
  /** Everything else: you are simply removed. */
  willLeave: { id: string; name: string }[]
}

export async function deletionPlan(userId: string): Promise<DeletionPlan> {
  const rows = await withDb((tx) => tx.rows<any>(
    `SELECT w.id, w.name, m.role,
            (SELECT count(*)::int FROM memberships x WHERE x.workspace_id = w.id) AS members,
            (SELECT count(*)::int FROM memberships x WHERE x.workspace_id = w.id AND x.role = 'owner') AS owners
       FROM memberships m JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = $1 AND w.status <> 'deleted'`, [userId]), { readOnly: true })
  const plan: DeletionPlan = { willDelete: [], blocked: [], willLeave: [] }
  for (const r of rows) {
    const soleOwner = r.role === 'owner' && r.owners <= 1
    if (soleOwner && r.members <= 1) plan.willDelete.push({ id: r.id, name: r.name })
    else if (soleOwner) plan.blocked.push({ id: r.id, name: r.name, members: r.members })
    else plan.willLeave.push({ id: r.id, name: r.name })
  }
  return plan
}

/**
 * Permanent and immediate. Workspaces where this person is the only member are removed with everything in them;
 * elsewhere they are just removed from the membership list. The caller has confirmed the password.
 */
export async function requestAccountDeletion(userId: string, email: string) {
  const plan = await deletionPlan(userId)
  if (plan.blocked.length) throw new DomainError('LAST_OWNER', `Make someone else an owner of ${plan.blocked.map((b) => b.name).join(', ')} before deleting your account.`, { blocked: plan.blocked })
  for (const w of plan.willDelete) await purgeWorkspace(w.id)
  await withDb(async (tx) => {
    for (const w of plan.willLeave) {
      await tx.query(`UPDATE api_keys SET revoked_at = now() WHERE workspace_id = $1 AND created_by = $2 AND revoked_at IS NULL`, [w.id, userId])
      await append(tx, { workspaceId: w.id, actorUserId: userId, action: 'member.left', targetType: 'user', targetId: userId, detail: { reason: 'account deleted' } })
    }
    await enqueue(tx, { topic: 'email.send', payload: accountDeletionMail(email) })
    await tx.query(`DELETE FROM users WHERE id = $1`, [userId])
  })
  drainSoon()
  return { plan }
}
