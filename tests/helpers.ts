import { createHash } from 'node:crypto'
import { newId } from '@/lib/ids'
import { tx } from '@/lib/db'
import { signup, getUserById, type User } from '@/modules/identity'
import { loadUserCtx, listWorkspaces, createWorkspace } from '@/modules/workspaces'
import { invite, acceptInvitation } from '@/modules/workspaces'
import type { Ctx, Role } from '@/modules/workspaces/rbac'
import { drain } from '@/modules/outbox'
import { createBucket } from '@/modules/buckets'
import { uploadDirect } from '@/modules/objects/uploads'

export const PASSWORD = 'correct horse battery staple'
let n = 0
export const uniq = (p = 'x') => `${p}${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 6)}`
export const sha256 = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex')
export const bytes = (s: string) => new TextEncoder().encode(s)

export async function makeUser(opts: { verified?: boolean; name?: string } = {}): Promise<User> {
  const email = `${uniq('u')}@example.test`
  const { userId } = await signup({ email, password: PASSWORD, displayName: opts.name ?? 'Test User' }, { ip: `10.${n % 250}.${(n * 7) % 250}.1` })
  if (opts.verified !== false) await tx((t) => t.query(`UPDATE users SET email_verified_at = now() WHERE id = $1`, [userId]))
  return (await getUserById(userId))!
}

export async function ctxFor(user: User, workspaceId: string): Promise<Ctx> {
  const c = await loadUserCtx(user.id, workspaceId, { requestId: uniq('req') })
  if (!c) throw new Error('not a member')
  return c
}

/** A user plus their personal workspace context (owner). */
export async function makeOwner(opts: { verified?: boolean } = {}) {
  const user = await makeUser(opts)
  const ws = (await listWorkspaces(user.id))[0]!
  return { user, ws, ctx: await ctxFor(user, ws.id) }
}

export async function addMember(ownerCtx: Ctx, role: Exclude<Role, 'owner'>) {
  const u = await makeUser()
  const inv = await invite(ownerCtx, { email: u.email, role })
  await drain(50)
  await acceptInvitation(u, inv.link.split('/invite/')[1]!)
  return { user: u, ctx: await ctxFor(u, ownerCtx.workspaceId) }
}

export async function makeBucket(ctx: Ctx, extra: Parameters<typeof createBucket>[1] = {}) {
  return createBucket(ctx, { slug: uniq('bkt').toLowerCase().replace(/[^a-z0-9]/g, ''), ...extra })
}

export async function put(ctx: Ctx, bucket: string, key: string, content: string | Uint8Array, type = 'text/plain') {
  const data = typeof content === 'string' ? bytes(content) : content
  return uploadDirect(ctx, bucket, { key, contentType: type, data })
}

export const sql = <T extends Record<string, any> = any>(q: string, p: unknown[] = []) => tx((t) => t.rows<T>(q, p))

export async function drainAll() {
  for (let i = 0; i < 50; i++) { const r = await drain(200); if (!r.processed && !r.failed) return }
}

export { newId, drain, createWorkspace }
