import { keyCan, roleCan, roleRank, type Permission, type Principal } from '../workspaces/rbac'

export type Action = 'read' | 'write' | 'delete' | 'share'
export const ACTIONS: Action[] = ['read', 'write', 'delete', 'share']
export const isAction = (v: unknown): v is Action => ACTIONS.includes(v as Action)

export interface PolicyRule {
  id?: string
  scope: 'bucket' | 'prefix' | 'object'
  objectId?: string | null
  prefix?: string | null
  effect: 'allow' | 'deny'
  principalType: 'user' | 'role' | 'api_key' | 'any'
  principalRef: string
  actions: string[]
}

export interface ObjectRef { id: string; key: string; ownerType: 'user' | 'api_key'; ownerId: string; accessMode: 'workspace' | 'owner' }
export interface BucketRef { id: string }

export interface Decision { allowed: boolean; reason: 'allowed' | 'key_scope' | 'no_permission' | 'policy_deny' | 'owner_only' | 'policy_allow' }

const BASE: Record<Action, Permission> = { read: 'object.read', write: 'object.write', delete: 'object.delete', share: 'link.create' }

function principalMatches(rule: PolicyRule, p: Principal): boolean {
  switch (rule.principalType) {
    case 'any': return true
    case 'user': return p.kind === 'user' && p.userId === rule.principalRef
    case 'role': return p.kind === 'user' && p.role === rule.principalRef
    case 'api_key': return p.kind === 'key' && p.keyId === rule.principalRef
  }
}

function ruleApplies(rule: PolicyRule, obj: ObjectRef | null): boolean {
  if (rule.scope === 'bucket') return true
  if (rule.scope === 'prefix') return !!obj && rule.prefix != null && obj.key.startsWith(rule.prefix)
  return !!obj && rule.objectId === obj.id
}

const ruleHasAction = (rule: PolicyRule, a: Action) => rule.actions.includes(a) || rule.actions.includes('*')

/**
 * Pure decision function. Order: API key bucket scope, then explicit deny, then owner-only mode, then the role or
 * key permission, then explicit allow. Anything not allowed is denied (default deny).
 */
export function decide(input: { principal: Principal; action: Action; bucket: BucketRef; object: ObjectRef | null; policies: PolicyRule[] }): Decision {
  const { principal: p, action, bucket, object: obj, policies } = input
  if (p.kind === 'key' && p.bucketIds && !p.bucketIds.includes(bucket.id)) return { allowed: false, reason: 'key_scope' }

  const matching = policies.filter((r) => principalMatches(r, p) && ruleApplies(r, obj) && ruleHasAction(r, action))
  if (matching.some((r) => r.effect === 'deny')) return { allowed: false, reason: 'policy_deny' }
  const explicitAllow = matching.some((r) => r.effect === 'allow')

  const perm = BASE[action]
  let base = p.kind === 'user' ? roleCan(p.role, perm) : keyCan(p.permission, perm)
  // Members delete only their own objects; admins and above delete any.
  if (action === 'delete' && base && obj) {
    const any = p.kind === 'user' ? roleCan(p.role, 'object.delete_any') : keyCan(p.permission, 'object.delete_any')
    const mine = obj.ownerType === (p.kind === 'user' ? 'user' : 'api_key') && obj.ownerId === (p.kind === 'user' ? p.userId : p.keyId)
    if (!any && !mine) base = false
  }

  if (obj?.accessMode === 'owner' && !explicitAllow) {
    const mine = obj.ownerType === (p.kind === 'user' ? 'user' : 'api_key') && obj.ownerId === (p.kind === 'user' ? p.userId : p.keyId)
    const admin = p.kind === 'user' && roleRank[p.role] >= roleRank.admin
    if (!mine && !admin) return { allowed: false, reason: 'owner_only' }
  }
  if (base) return { allowed: true, reason: 'allowed' }
  if (explicitAllow) return { allowed: true, reason: 'policy_allow' }
  return { allowed: false, reason: 'no_permission' }
}
