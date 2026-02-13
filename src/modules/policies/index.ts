import { newId } from '@/lib/ids'
import { tx as withDb, type Tx } from '@/lib/db'
import { DomainError } from '@/lib/errors'
import { auditCtx, requireActive, need } from '../workspaces/guard'
import { principalId, type Ctx } from '../workspaces/rbac'
import { decide, isAction, type Action, type Decision, type ObjectRef, type PolicyRule } from './engine'

export * from './engine'

export interface ObjectLike { id: string; key: string; owner_type: 'user' | 'api_key'; owner_id: string; access_mode: 'workspace' | 'owner' }

export const toRef = (o: ObjectLike): ObjectRef => ({ id: o.id, key: o.key, ownerType: o.owner_type, ownerId: o.owner_id, accessMode: o.access_mode })

const mapRule = (r: any): PolicyRule & { id: string } => ({ id: r.id, scope: r.scope, objectId: r.object_id, prefix: r.prefix, effect: r.effect, principalType: r.principal_type, principalRef: r.principal_ref, actions: r.actions })

/** All rules that could apply to anything in the bucket; the engine filters per object. */
export async function loadRules(tx: Tx, workspaceId: string, bucketId: string): Promise<(PolicyRule & { id: string })[]> {
  const rows = await tx.rows<any>(`SELECT * FROM policies WHERE workspace_id = $1 AND bucket_id = $2`, [workspaceId, bucketId])
  return rows.map(mapRule)
}

/** Evaluates one action. `object` is null for bucket-level checks and for objects that do not exist yet (pass a draft ref then). */
export async function evaluate(tx: Tx, ctx: Ctx, action: Action, bucketId: string, object: ObjectRef | null): Promise<Decision> {
  requireActive(ctx)
  const policies = await loadRules(tx, ctx.workspaceId, bucketId)
  return decide({ principal: ctx.principal, action, bucket: { id: bucketId }, object, policies })
}

export async function authorize(tx: Tx, ctx: Ctx, action: Action, bucketId: string, object: ObjectRef | null) {
  const d = await evaluate(tx, ctx, action, bucketId, object)
  if (!d.allowed) throw new DomainError('FORBIDDEN', denyMessage(d.reason, action), { reason: d.reason, action })
  return d
}

function denyMessage(reason: Decision['reason'], action: Action) {
  switch (reason) {
    case 'key_scope': return 'This API key is not scoped to that bucket.'
    case 'policy_deny': return `An access policy denies ${action} here.`
    case 'owner_only': return 'This object is limited to its owner and admins.'
    default: return `Your role does not allow ${action} here.`
  }
}

/** A draft ref for an object about to be created by the caller. */
export const draftRef = (ctx: Ctx, key: string): ObjectRef => ({ id: '', key, ownerType: ctx.principal.kind === 'user' ? 'user' : 'api_key', ownerId: principalId(ctx.principal), accessMode: 'workspace' })

// ------------------------------------------------------------------ rule management

export interface RuleInput { effect: 'allow' | 'deny'; principalType: PolicyRule['principalType']; principalRef?: string; actions: string[] }

function validateRule(r: RuleInput) {
  if (r.effect !== 'allow' && r.effect !== 'deny') throw new DomainError('VALIDATION', 'Choose allow or deny.', { field: 'effect' })
  if (!['user', 'role', 'api_key', 'any'].includes(r.principalType)) throw new DomainError('VALIDATION', 'Unknown principal type.', { field: 'principalType' })
  if (r.principalType === 'role' && !['owner', 'admin', 'member', 'viewer'].includes(r.principalRef ?? '')) throw new DomainError('VALIDATION', 'Choose a role.', { field: 'principalRef' })
  if (r.principalType !== 'any' && !r.principalRef) throw new DomainError('VALIDATION', 'Choose who the rule applies to.', { field: 'principalRef' })
  if (!r.actions.length || !r.actions.every((a) => isAction(a) || a === '*')) throw new DomainError('VALIDATION', 'Choose at least one action: read, write, delete or share.', { field: 'actions' })
}

async function bucketOf(tx: Tx, ctx: Ctx, bucketId: string) {
  const b = await tx.one<{ id: string }>(`SELECT id FROM buckets WHERE id = $1 AND workspace_id = $2 AND deleted_at IS NULL`, [bucketId, ctx.workspaceId])
  if (!b) throw new DomainError('NOT_FOUND', 'Bucket not found.')
  return b
}

export async function listBucketRules(ctx: Ctx, bucketId: string) {
  return withDb(async (tx) => {
    await bucketOf(tx, ctx, bucketId)
    return (await loadRules(tx, ctx.workspaceId, bucketId)).filter((r) => r.scope !== 'object')
  }, { readOnly: true })
}

export async function addBucketRule(ctx: Ctx, bucketId: string, input: RuleInput & { prefix?: string }) {
  need(ctx, 'policy.manage')
  validateRule(input)
  const prefix = input.prefix?.trim() || null
  return withDb(async (tx) => {
    await bucketOf(tx, ctx, bucketId)
    const id = newId('pol')
    await tx.query(
      `INSERT INTO policies (id, workspace_id, scope, bucket_id, prefix, effect, principal_type, principal_ref, actions, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [id, ctx.workspaceId, prefix ? 'prefix' : 'bucket', bucketId, prefix, input.effect, input.principalType, input.principalRef ?? '*', input.actions, principalId(ctx.principal)])
    await auditCtx(tx, ctx, { action: 'policy.created', targetType: 'bucket', targetId: bucketId, after: { id, prefix, ...input } })
    return id
  })
}

export async function removeRule(ctx: Ctx, ruleId: string) {
  need(ctx, 'policy.manage')
  await withDb(async (tx) => {
    const r = await tx.one<any>(`DELETE FROM policies WHERE id = $1 AND workspace_id = $2 RETURNING bucket_id, object_id`, [ruleId, ctx.workspaceId])
    if (!r) throw new DomainError('NOT_FOUND', 'Rule not found.')
    await auditCtx(tx, ctx, { action: 'policy.deleted', targetType: r.object_id ? 'object' : 'bucket', targetId: r.object_id ?? r.bucket_id, detail: { ruleId } })
  })
}

/**
 * Replaces an object's policy: its access mode plus its object-scoped rules. Bucket and prefix rules are untouched.
 * Allowed for admins, and for the object's owner when they hold write access.
 */
export async function setObjectPolicy(ctx: Ctx, objectId: string, input: { accessMode: 'workspace' | 'owner'; rules: RuleInput[] }) {
  if (!['workspace', 'owner'].includes(input.accessMode)) throw new DomainError('VALIDATION', 'Unknown access mode.', { field: 'accessMode' })
  input.rules.forEach(validateRule)
  if (input.rules.length > 20) throw new DomainError('VALIDATION', 'At most 20 rules per object.')
  await withDb(async (tx) => {
    const o = await tx.one<any>(`SELECT * FROM objects WHERE id = $1 AND workspace_id = $2 AND state NOT IN ('purged') FOR UPDATE`, [objectId, ctx.workspaceId])
    if (!o) throw new DomainError('NOT_FOUND', 'Object not found.')
    const mine = o.owner_type === (ctx.principal.kind === 'user' ? 'user' : 'api_key') && o.owner_id === principalId(ctx.principal)
    const adminOk = ctx.principal.kind === 'key' ? ctx.principal.permission === 'admin' : ['owner', 'admin'].includes(ctx.principal.role)
    if (!adminOk && !(mine && (await evaluate(tx, ctx, 'write', o.bucket_id, toRef(o))).allowed)) throw new DomainError('FORBIDDEN', 'Only admins and the object owner can change its policy.')
    if (ctx.principal.kind === 'key' && ctx.principal.bucketIds && !ctx.principal.bucketIds.includes(o.bucket_id)) throw new DomainError('FORBIDDEN', 'This API key is not scoped to that bucket.')
    await tx.query(`DELETE FROM policies WHERE workspace_id = $1 AND object_id = $2`, [ctx.workspaceId, objectId])
    for (const r of input.rules) {
      await tx.query(
        `INSERT INTO policies (id, workspace_id, scope, bucket_id, object_id, effect, principal_type, principal_ref, actions, created_by) VALUES ($1,$2,'object',$3,$4,$5,$6,$7,$8,$9)`,
        [newId('pol'), ctx.workspaceId, o.bucket_id, objectId, r.effect, r.principalType, r.principalRef ?? '*', r.actions, principalId(ctx.principal)])
    }
    await tx.query(`UPDATE objects SET access_mode = $3, version = version + 1 WHERE id = $1 AND workspace_id = $2`, [objectId, ctx.workspaceId, input.accessMode])
    await auditCtx(tx, ctx, { action: 'object.policy_changed', targetType: 'object', targetId: objectId, before: { accessMode: o.access_mode }, after: { accessMode: input.accessMode, rules: input.rules } })
  })
}

export async function getObjectPolicy(ctx: Ctx, objectId: string) {
  return withDb(async (tx) => {
    const o = await tx.one<any>(`SELECT id, bucket_id, access_mode FROM objects WHERE id = $1 AND workspace_id = $2`, [objectId, ctx.workspaceId])
    if (!o) throw new DomainError('NOT_FOUND', 'Object not found.')
    const rules = (await loadRules(tx, ctx.workspaceId, o.bucket_id)).filter((r) => r.scope === 'object' && r.objectId === objectId)
    return { accessMode: o.access_mode as 'workspace' | 'owner', rules }
  }, { readOnly: true })
}
