import { randomBytes } from 'node:crypto'
import { newId } from '@/lib/ids'
import { tx as withDb, isUniqueViolation, type Tx } from '@/lib/db'
import { encrypt, hashToken, randomToken } from '@/lib/crypto'
import { env } from '@/lib/env'
import { DomainError } from '@/lib/errors'
import { objectStore } from '@/lib/storage'
import { append } from '../audit'
import { enqueue, drainSoon } from '../outbox'
import { PLANS, limitsFor, type PlanKey } from '../plans'
import { inviteMail } from '../identity/mail'
import { auditCtx, need } from './guard'
import { isRole, roleRank, type Ctx, type Role } from './rbac'

export interface WorkspaceRow { id: string; slug: string; name: string; plan: PlanKey; status: 'active' | 'suspended'; role: Role; createdAt: Date }

const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'workspace'

export function newSigningSecret() { return randomBytes(32).toString('base64url') }

export async function insertSigningKey(tx: Tx, workspaceId: string) {
  const kid = `k_${randomToken(6)}`
  await tx.query(`INSERT INTO signing_keys (kid, workspace_id, secret_enc) VALUES ($1,$2,$3)`, [kid, workspaceId, encrypt(newSigningSecret())])
  return kid
}

/** Creates a workspace, its owner membership, a signing key and a subscription row, all in the caller's transaction. */
export async function createWorkspaceTx(tx: Tx, userId: string, input: { name: string; plan?: PlanKey }, meta: { ip?: string; requestId?: string } = {}) {
  const name = input.name.trim()
  if (!name || name.length > 80) throw new DomainError('VALIDATION', 'Workspace name must be 1 to 80 characters.', { field: 'name' })
  const id = newId('wsp')
  const slug = `${slugify(name)}-${randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`
  const plan = input.plan ?? 'free'
  await tx.query(`INSERT INTO workspaces (id, slug, name, plan, created_by) VALUES ($1,$2,$3,$4,$5)`, [id, slug, name, plan, userId])
  await tx.query(`INSERT INTO memberships (id, workspace_id, user_id, role) VALUES ($1,$2,$3,'owner')`, [newId('mem'), id, userId])
  await insertSigningKey(tx, id)
  const now = new Date()
  await tx.query(`INSERT INTO subscriptions (workspace_id, plan, period_start, period_end) VALUES ($1,$2,$3,$4)`, [id, plan, now, new Date(now.getTime() + 30 * 86_400_000)])
  await append(tx, { workspaceId: id, actorUserId: userId, action: 'workspace.created', targetType: 'workspace', targetId: id, after: { name, plan }, ip: meta.ip, requestId: meta.requestId })
  return { id, slug, name, plan }
}

export const createWorkspace = (userId: string, input: { name: string; plan?: PlanKey }, meta?: { ip?: string; requestId?: string }) =>
  withDb((tx) => createWorkspaceTx(tx, userId, input, meta))

export async function listWorkspaces(userId: string): Promise<WorkspaceRow[]> {
  const rows = await withDb((tx) => tx.rows<any>(
    `SELECT w.*, m.role FROM memberships m JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = $1 AND w.status <> 'deleted' ORDER BY w.created_at`, [userId]), { readOnly: true })
  return rows.map((r) => ({ id: r.id, slug: r.slug, name: r.name, plan: r.plan, status: r.status, role: r.role, createdAt: r.created_at }))
}

/** Builds a request context for a signed-in user. Returns null when the user is not a member (callers answer 404). */
export async function loadUserCtx(userId: string, workspaceId: string, meta: { ip?: string; requestId?: string } = {}): Promise<Ctx | null> {
  const r = await withDb((tx) => tx.one<any>(
    `SELECT w.*, m.role FROM memberships m JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = $1 AND w.id = $2 AND w.status <> 'deleted'`, [userId, workspaceId]), { readOnly: true })
  if (!r) return null
  return { workspaceId: r.id, slug: r.slug, name: r.name, plan: r.plan, status: r.status, limitsOverride: r.limits_override, principal: { kind: 'user', userId, role: r.role }, ...meta }
}

export const loadLimits = (ctx: Pick<Ctx, 'plan' | 'limitsOverride'>) => limitsFor(ctx.plan, ctx.limitsOverride)

// ------------------------------------------------------------------ members

export interface MemberRow { userId: string; name: string; email: string; role: Role; joinedAt: Date; verified: boolean }

export async function listMembers(ctx: Ctx): Promise<MemberRow[]> {
  const rows = await withDb((tx) => tx.rows<any>(
    `SELECT u.id, u.display_name, u.email, u.email_verified_at, m.role, m.created_at FROM memberships m JOIN users u ON u.id = m.user_id
      WHERE m.workspace_id = $1 ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'member' THEN 2 ELSE 3 END, u.display_name`, [ctx.workspaceId]), { readOnly: true })
  return rows.map((r) => ({ userId: r.id, name: r.display_name, email: r.email, role: r.role, joinedAt: r.created_at, verified: !!r.email_verified_at }))
}

const ownerCount = async (tx: Tx, workspaceId: string) => (await tx.one<{ n: number }>(`SELECT count(*)::int AS n FROM memberships WHERE workspace_id = $1 AND role = 'owner'`, [workspaceId]))!.n

async function assertCanManage(ctx: Ctx, target: Role) {
  if (ctx.principal.kind !== 'user') throw new DomainError('FORBIDDEN', 'API keys cannot manage members.')
  need(ctx, 'members.manage')
  // Only an owner can touch owners or hand out ownership.
  if (target === 'owner' && ctx.principal.role !== 'owner') throw new DomainError('FORBIDDEN', 'Only an owner can change owners.')
}

export async function changeRole(ctx: Ctx, userId: string, role: Role) {
  if (!isRole(role)) throw new DomainError('VALIDATION', 'Unknown role.', { field: 'role' })
  await assertCanManage(ctx, role)
  return withDb(async (tx) => {
    const cur = await tx.one<{ role: Role }>(`SELECT role FROM memberships WHERE workspace_id = $1 AND user_id = $2 FOR UPDATE`, [ctx.workspaceId, userId])
    if (!cur) throw new DomainError('NOT_FOUND', 'That person is not in this workspace.')
    await assertCanManage(ctx, cur.role)
    if (cur.role === 'owner' && role !== 'owner' && (await ownerCount(tx, ctx.workspaceId)) <= 1) throw new DomainError('LAST_OWNER', 'A workspace needs at least one owner. Make someone else an owner first.')
    await tx.query(`UPDATE memberships SET role = $3 WHERE workspace_id = $1 AND user_id = $2`, [ctx.workspaceId, userId, role])
    await auditCtx(tx, ctx, { action: 'member.role_changed', targetType: 'user', targetId: userId, before: { role: cur.role }, after: { role } })
  }, { serializable: true })
}

export async function removeMember(ctx: Ctx, userId: string) {
  const self = ctx.principal.kind === 'user' && ctx.principal.userId === userId
  if (!self) await assertCanManage(ctx, 'viewer')
  await withDb(async (tx) => {
    const cur = await tx.one<{ role: Role }>(`SELECT role FROM memberships WHERE workspace_id = $1 AND user_id = $2 FOR UPDATE`, [ctx.workspaceId, userId])
    if (!cur) throw new DomainError('NOT_FOUND', 'That person is not in this workspace.')
    if (!self) await assertCanManage(ctx, cur.role)
    if (cur.role === 'owner' && (await ownerCount(tx, ctx.workspaceId)) <= 1) throw new DomainError('LAST_OWNER', 'A workspace needs at least one owner.')
    await tx.query(`DELETE FROM memberships WHERE workspace_id = $1 AND user_id = $2`, [ctx.workspaceId, userId])
    // Keys the person created stop with them.
    await tx.query(`UPDATE api_keys SET revoked_at = now() WHERE workspace_id = $1 AND created_by = $2 AND revoked_at IS NULL`, [ctx.workspaceId, userId])
    await tx.query(`UPDATE users SET last_org_id = NULL WHERE id = $1 AND last_org_id = $2`, [userId, ctx.workspaceId])
    await auditCtx(tx, ctx, { action: self ? 'member.left' : 'member.removed', targetType: 'user', targetId: userId })
  }, { serializable: true })
}

// ------------------------------------------------------------------ invitations

export interface InvitationRow { id: string; email: string; role: Role; expiresAt: Date; status: 'pending' | 'accepted' | 'revoked' | 'expired'; createdAt: Date }

const invStatus = (r: any): InvitationRow['status'] => (r.accepted_at ? 'accepted' : r.revoked_at ? 'revoked' : new Date(r.expires_at) <= new Date() ? 'expired' : 'pending')

export async function listInvitations(ctx: Ctx): Promise<InvitationRow[]> {
  const rows = await withDb((tx) => tx.rows<any>(`SELECT * FROM invitations WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 100`, [ctx.workspaceId]), { readOnly: true })
  return rows.map((r) => ({ id: r.id, email: r.email, role: r.role, expiresAt: r.expires_at, status: invStatus(r), createdAt: r.created_at }))
}

export async function invite(ctx: Ctx, input: { email: string; role: Role }) {
  await assertCanManage(ctx, input.role === 'owner' ? 'owner' : 'viewer')
  if (input.role === 'owner') throw new DomainError('VALIDATION', 'Invite as admin, member or viewer. Promote to owner after they join.', { field: 'role' })
  const email = input.email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new DomainError('VALIDATION', 'Enter a valid email address.', { field: 'email' })
  const token = randomToken(32)
  const inviter = ctx.principal.kind === 'user' ? ctx.principal.userId : null
  const out = await withDb(async (tx) => {
    const counts = await tx.one<{ members: number; pending: number }>(
      `SELECT (SELECT count(*)::int FROM memberships WHERE workspace_id = $1) AS members,
              (SELECT count(*)::int FROM invitations WHERE workspace_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()) AS pending`, [ctx.workspaceId])
    const limit = loadLimits(ctx).members
    if (counts!.members + counts!.pending >= limit) throw new DomainError('PLAN_LIMIT', `Your plan allows ${limit} members, including pending invitations.`, { metric: 'members', limit })
    const dup = await tx.one(`SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1 AND u.email = $2`, [ctx.workspaceId, email])
    if (dup) throw new DomainError('CONFLICT', 'That person is already a member.', { field: 'email' })
    await tx.query(`UPDATE invitations SET revoked_at = now() WHERE workspace_id = $1 AND email = $2 AND accepted_at IS NULL AND revoked_at IS NULL`, [ctx.workspaceId, email])
    const id = newId('inv')
    const expires = new Date(Date.now() + 7 * 86_400_000)
    await tx.query(`INSERT INTO invitations (id, workspace_id, email, role, token_hash, invited_by, expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [id, ctx.workspaceId, email, input.role, hashToken(token), inviter, expires])
    const who = inviter ? (await tx.one<{ display_name: string }>(`SELECT display_name FROM users WHERE id = $1`, [inviter]))?.display_name ?? 'A teammate' : 'A teammate'
    await enqueue(tx, { topic: 'email.send', payload: inviteMail(email, ctx.name, who, input.role, token, expires) })
    await auditCtx(tx, ctx, { action: 'member.invited', targetType: 'invitation', targetId: id, after: { email, role: input.role } })
    return { id, link: `${env().APP_URL}/invite/${token}` }
  })
  drainSoon()
  return out
}

export async function revokeInvitation(ctx: Ctx, id: string) {
  await assertCanManage(ctx, 'viewer')
  await withDb(async (tx) => {
    const r = await tx.query(`UPDATE invitations SET revoked_at = now() WHERE id = $1 AND workspace_id = $2 AND accepted_at IS NULL AND revoked_at IS NULL`, [id, ctx.workspaceId])
    if (!r.rowCount) throw new DomainError('NOT_FOUND', 'Invitation not found.')
    await auditCtx(tx, ctx, { action: 'member.invitation_revoked', targetType: 'invitation', targetId: id })
  })
}

export async function previewInvitation(token: string) {
  const r = await withDb((tx) => tx.one<any>(
    `SELECT i.*, w.name AS workspace_name, u.display_name AS inviter_name FROM invitations i JOIN workspaces w ON w.id = i.workspace_id LEFT JOIN users u ON u.id = i.invited_by WHERE i.token_hash = $1`, [hashToken(token)]), { readOnly: true })
  if (!r) return null
  return { id: r.id, workspaceName: r.workspace_name as string, inviterName: (r.inviter_name as string | null) ?? null, email: r.email as string, role: r.role as Role, roleName: (r.role as string).replace(/^./, (c) => c.toUpperCase()), expiresAt: r.expires_at as Date, state: invStatus(r) }
}

export async function acceptInvitation(user: { id: string; email: string; emailVerified: boolean }, token: string) {
  return withDb(async (tx) => {
    const r = await tx.one<any>(`SELECT * FROM invitations WHERE token_hash = $1 FOR UPDATE`, [hashToken(token)])
    if (!r) throw new DomainError('TOKEN_INVALID', 'This invitation is not valid.')
    if (r.accepted_at) throw new DomainError('TOKEN_USED', 'This invitation was already accepted.')
    if (r.revoked_at) throw new DomainError('TOKEN_INVALID', 'This invitation was revoked.')
    if (new Date(r.expires_at) <= new Date()) throw new DomainError('TOKEN_EXPIRED', 'This invitation has expired. Ask for a new one.')
    if (r.email.toLowerCase() !== user.email.toLowerCase()) throw new DomainError('FORBIDDEN', `This invitation is for ${r.email}. Log in with that address.`)
    if (!user.emailVerified) throw new DomainError('EMAIL_NOT_VERIFIED', 'Verify your email address to accept an invitation.')
    try {
      await tx.query(`INSERT INTO memberships (id, workspace_id, user_id, role) VALUES ($1,$2,$3,$4)`, [newId('mem'), r.workspace_id, user.id, r.role])
    } catch (e) { if (!isUniqueViolation(e)) throw e }
    await tx.query(`UPDATE invitations SET accepted_at = now() WHERE id = $1`, [r.id])
    await tx.query(`UPDATE users SET last_org_id = $2 WHERE id = $1`, [user.id, r.workspace_id])
    await append(tx, { workspaceId: r.workspace_id, actorUserId: user.id, action: 'member.joined', targetType: 'user', targetId: user.id, after: { role: r.role } })
    return { workspaceId: r.workspace_id as string }
  })
}

// ------------------------------------------------------------------ settings and lifecycle

export async function renameWorkspace(ctx: Ctx, name: string) {
  need(ctx, 'workspace.manage')
  const n = name.trim()
  if (!n || n.length > 80) throw new DomainError('VALIDATION', 'Workspace name must be 1 to 80 characters.', { field: 'name' })
  await withDb(async (tx) => {
    await tx.query(`UPDATE workspaces SET name = $2 WHERE id = $1`, [ctx.workspaceId, n])
    await auditCtx(tx, ctx, { action: 'workspace.renamed', targetType: 'workspace', targetId: ctx.workspaceId, before: { name: ctx.name }, after: { name: n } })
  })
}

/** Rotates the signing key: the old one keeps verifying existing links (retiring); new links use the new key. */
export async function rotateSigningKey(ctx: Ctx) {
  need(ctx, 'workspace.manage')
  return withDb(async (tx) => {
    await tx.query(`UPDATE signing_keys SET status = 'retiring' WHERE workspace_id = $1 AND status = 'active'`, [ctx.workspaceId])
    const kid = await insertSigningKey(tx, ctx.workspaceId)
    await auditCtx(tx, ctx, { action: 'workspace.signing_key_rotated', targetType: 'signing_key', targetId: kid })
    return { kid }
  })
}

/** Removes bytes then rows. Used by workspace deletion and account deletion; irreversible. */
export async function purgeWorkspace(workspaceId: string) {
  const store = objectStore()
  const objs = await withDb((tx) => tx.rows<{ storage_key: string }>(`SELECT storage_key FROM objects WHERE workspace_id = $1 AND state <> 'purged'`, [workspaceId]), { readOnly: true })
  for (const o of objs) await store.delete(o.storage_key).catch(() => {})
  await withDb(async (tx) => {
    const staged = await tx.rows<{ id: string }>(`SELECT id FROM upload_sessions WHERE workspace_id = $1`, [workspaceId])
    for (const s of staged) await store.delete(`stg/${s.id}`).catch(() => {})
    await tx.query(`UPDATE users SET last_org_id = NULL WHERE last_org_id = $1`, [workspaceId])
    await tx.query(`DELETE FROM outbox WHERE workspace_id = $1`, [workspaceId])
    await tx.query(`DELETE FROM workspaces WHERE id = $1`, [workspaceId])
  })
}

export async function deleteWorkspace(ctx: Ctx) {
  need(ctx, 'workspace.delete', 'Only an owner can delete a workspace.')
  await purgeWorkspace(ctx.workspaceId)
}

export async function suspendOwnedWorkspaces(tx: Tx, userId: string) {
  // A workspace is suspended when every owner is deactivated; here the deactivating user is its only owner.
  await tx.query(
    `UPDATE workspaces w SET status = 'suspended'
      WHERE w.status = 'active' AND EXISTS (SELECT 1 FROM memberships m WHERE m.workspace_id = w.id AND m.user_id = $1 AND m.role = 'owner')
        AND NOT EXISTS (SELECT 1 FROM memberships m2 JOIN users u ON u.id = m2.user_id WHERE m2.workspace_id = w.id AND m2.role = 'owner' AND m2.user_id <> $1 AND u.status = 'active')`, [userId])
}

export async function reactivateOwnedWorkspaces(tx: Tx, userId: string) {
  await tx.query(`UPDATE workspaces w SET status = 'active' WHERE w.status = 'suspended' AND EXISTS (SELECT 1 FROM memberships m WHERE m.workspace_id = w.id AND m.user_id = $1 AND m.role = 'owner')`, [userId])
}

export { PLANS, roleRank }
