import { DomainError } from '@/lib/errors'
import { append, type AuditEvent } from '../audit'
import type { Tx } from '@/lib/db'
import { can, principalId, type Ctx, type Permission } from './rbac'

/** 403 for a missing permission. Callers resolve the workspace first, so cross-tenant ids already 404 before this runs. */
export function need(ctx: Ctx, p: Permission, message?: string) {
  if (ctx.status === 'suspended') throw new DomainError('WORKSPACE_SUSPENDED', 'This workspace is suspended because its owner deactivated their account.')
  if (!can(ctx, p)) throw new DomainError('FORBIDDEN', message ?? 'Your role does not allow this.', { permission: p })
}

/** Read access to a suspended workspace is also refused: deactivation stops API keys and links. */
export function requireActive(ctx: Ctx) {
  if (ctx.status === 'suspended') throw new DomainError('WORKSPACE_SUSPENDED', 'This workspace is suspended because its owner deactivated their account.')
}

/** Audit helper that fills actor and request fields from the context. */
export const auditCtx = (tx: Tx, ctx: Ctx, e: Omit<AuditEvent, 'workspaceId' | 'actorUserId' | 'actorId' | 'actorType' | 'ip' | 'requestId'>) =>
  append(tx, { ...e, workspaceId: ctx.workspaceId, actorType: ctx.principal.kind === 'user' ? 'user' : 'api_key', actorId: principalId(ctx.principal), ip: ctx.ip, requestId: ctx.requestId })
