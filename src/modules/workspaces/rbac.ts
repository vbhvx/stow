export type Role = 'owner' | 'admin' | 'member' | 'viewer'
export const ROLES: Role[] = ['owner', 'admin', 'member', 'viewer']
export const isRole = (v: unknown): v is Role => ROLES.includes(v as Role)
export const roleRank: Record<Role, number> = { owner: 400, admin: 300, member: 200, viewer: 100 }

export const PERMISSIONS = [
  'bucket.read', 'bucket.manage',
  'object.read', 'object.write', 'object.delete', 'object.delete_any',
  'link.read', 'link.create', 'link.revoke_any',
  'policy.manage', 'lifecycle.read', 'lifecycle.manage',
  'analytics.read', 'audit.read', 'apikey.manage', 'webhook.manage',
  'members.manage', 'workspace.manage', 'billing.manage', 'workspace.delete', 'support.use',
] as const
export type Permission = (typeof PERMISSIONS)[number]

const VIEWER: Permission[] = ['bucket.read', 'object.read', 'link.read', 'lifecycle.read', 'analytics.read', 'support.use']
const MEMBER: Permission[] = [...VIEWER, 'object.write', 'object.delete', 'link.create']
const ADMIN: Permission[] = [...MEMBER, 'bucket.manage', 'object.delete_any', 'link.revoke_any', 'policy.manage', 'lifecycle.manage', 'audit.read', 'apikey.manage', 'webhook.manage', 'members.manage', 'workspace.manage']
const OWNER: Permission[] = [...ADMIN, 'billing.manage', 'workspace.delete']

export const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  viewer: new Set(VIEWER), member: new Set(MEMBER), admin: new Set(ADMIN), owner: new Set(OWNER),
}

export const roleCan = (role: Role, p: Permission) => ROLE_PERMISSIONS[role].has(p)

export type KeyPermission = 'read' | 'write' | 'admin'
/** API keys carry one coarse permission, optionally limited to some buckets. They never manage billing, members or keys. */
const KEY_PERMS: Record<KeyPermission, ReadonlySet<Permission>> = {
  read: new Set<Permission>(['bucket.read', 'object.read', 'link.read', 'lifecycle.read']),
  write: new Set<Permission>(['bucket.read', 'object.read', 'object.write', 'object.delete', 'link.read', 'link.create', 'lifecycle.read']),
  admin: new Set<Permission>(['bucket.read', 'bucket.manage', 'object.read', 'object.write', 'object.delete', 'object.delete_any', 'link.read', 'link.create', 'link.revoke_any', 'policy.manage', 'lifecycle.read', 'lifecycle.manage', 'analytics.read']),
}
export const keyCan = (k: KeyPermission, p: Permission) => KEY_PERMS[k].has(p)

export type Principal =
  | { kind: 'user'; userId: string; role: Role }
  | { kind: 'key'; keyId: string; permission: KeyPermission; bucketIds: string[] | null; createdBy: string | null }

export const principalId = (p: Principal) => (p.kind === 'user' ? p.userId : p.keyId)
export const principalType = (p: Principal): 'user' | 'api_key' => (p.kind === 'user' ? 'user' : 'api_key')

/** Context for one request inside one workspace. Built once, passed explicitly; repositories always filter by workspaceId. */
export interface Ctx {
  workspaceId: string
  slug: string
  name: string
  plan: import('../plans').PlanKey
  status: 'active' | 'suspended'
  limitsOverride: Record<string, number> | null
  principal: Principal
  requestId?: string
  ip?: string
}

/** Workspace-level permission check (no resource). Bucket restrictions on keys are checked by `authorizeBucket`. */
export function can(ctx: Pick<Ctx, 'principal'>, p: Permission): boolean {
  const pr = ctx.principal
  return pr.kind === 'user' ? roleCan(pr.role, p) : keyCan(pr.permission, p)
}
