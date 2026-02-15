'use server'
import { revalidatePath } from 'next/cache'
import { DomainError } from '@/lib/errors'
import { env } from '@/lib/env'
import { tx } from '@/lib/db'
import { workspaceForAction } from '@/lib/server/session'
import { resendVerification } from '@/modules/identity'
import { createBucket } from '@/modules/buckets'
import { completeUpload, receiveUpload, startUpload } from '@/modules/objects/uploads'
import { createLink } from '@/modules/links'
import { createRule, dryRun } from '@/modules/lifecycle'
import { createKey } from '@/modules/apikeys'
import { drainSoon } from '@/modules/outbox'
import { formatBytes } from '@/modules/plans'
import type { ActionState } from '@/lib/server/actions'
import { act, field } from '@/app/_lib/act'
import { authForAction } from '@/app/_lib/auth'

export async function resendVerificationEmailAction(): Promise<ActionState> {
  return act(async () => {
    const { user } = await authForAction({ allowUnverified: true })
    if (user.emailVerified) return { ok: true, message: 'Your email is already verified.' }
    await resendVerification(user.id)
    return { ok: true, message: `We sent a new link to ${user.email}. The older link no longer works.` }
  })
}

/** "I verified, continue": reads the account again and refreshes the page the button was on. */
export async function recheckVerificationAction(path: string): Promise<ActionState> {
  return act(async () => {
    const { user } = await authForAction({ allowUnverified: true })
    if (!user.emailVerified) throw new DomainError('EMAIL_NOT_VERIFIED', 'This email address is not verified yet. Open the link in the email, then try again.')
    if (path.startsWith('/onboarding/') || path.startsWith('/app')) revalidatePath(path)
    return { ok: true, message: 'Email verified.' }
  })
}

const first = async () => {
  const { ctx } = await workspaceForAction()
  const b = await tx((t) => t.one<{ id: string; slug: string }>(`SELECT id, slug FROM buckets WHERE workspace_id = $1 AND deleted_at IS NULL ORDER BY created_at LIMIT 1`, [ctx.workspaceId]), { readOnly: true })
  return { ctx, bucket: b }
}

/** Starts a real upload of a small text file: it is verified by the same job as any other upload. */
export async function uploadSampleAction(): Promise<ActionState> {
  return act(async () => {
    const { ctx, bucket } = await first()
    if (!bucket) throw new DomainError('CONFLICT', 'Create a bucket first.')
    const body = new TextEncoder().encode(`Hello from Stow.\nThis sample file was uploaded at ${new Date().toISOString()}.\n`)
    const key = `samples/welcome-${Date.now().toString(36)}.txt`
    const t = await startUpload(ctx, bucket.id, { key, size: body.length, contentType: 'text/plain' })
    await receiveUpload(ctx, t.uploadId, body, body.length)
    await completeUpload(ctx, t.uploadId)
    drainSoon()
    revalidatePath('/onboarding/checklist')
    return { ok: true, message: `Uploading ${key}. It becomes available once it passes the checks.` }
  })
}

export async function createSampleLinkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { ctx } = await first()
    const o = await tx((t) => t.one<{ id: string }>(`SELECT id FROM objects WHERE workspace_id = $1 AND state = 'available' ORDER BY created_at DESC LIMIT 1`, [ctx.workspaceId]), { readOnly: true })
    if (!o) throw new DomainError('OBJECT_NOT_AVAILABLE', 'Upload a file and wait for it to become available first.')
    const ttl = Number(field(fd, 'ttl') || 3600)
    const l = await createLink(ctx, o.id, { ttlSeconds: ttl })
    revalidatePath('/onboarding/checklist')
    return { ok: true, message: 'Link created. Open it in a new tab, then come back.', data: { path: l.path, url: `${env().APP_URL}${l.path}`, expiresAt: l.expiresAt.toISOString() } }
  })
}

export async function previewSampleRuleAction(): Promise<ActionState> {
  return act(async () => {
    const { ctx, bucket } = await first()
    if (!bucket) throw new DomainError('CONFLICT', 'Create a bucket first.')
    const p = await dryRun(ctx, { draft: { bucket: bucket.id, prefix: 'tmp/', minAgeSeconds: 86_400 } })
    return { ok: true, message: `Dry run: ${p.matched} object${p.matched === 1 ? '' : 's'}, ${formatBytes(p.matchedBytes)} would be affected. Nothing was changed.` }
  })
}

export async function addSampleRuleAction(): Promise<ActionState> {
  return act(async () => {
    const { ctx, bucket } = await first()
    if (!bucket) throw new DomainError('CONFLICT', 'Create a bucket first.')
    await createRule(ctx, { name: 'Expire tmp/ after 24 hours', bucket: bucket.id, prefix: 'tmp/', minAgeSeconds: 86_400, enabled: true })
    revalidatePath('/onboarding/checklist')
    return { ok: true, message: 'Rule added and turned on. Objects under tmp/ now expire a day after they are created.' }
  })
}

export async function createSampleKeyAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { ctx } = await first()
    const k = await createKey(ctx, { name: field(fd, 'name').trim() || 'My first key', permission: 'write' })
    revalidatePath('/onboarding/checklist')
    return { ok: true, message: 'Key created. Copy it now: it is never shown again.', data: { key: k.key } }
  })
}

export async function createFirstBucketAction(): Promise<ActionState> {
  return act(async () => {
    const { ctx } = await first()
    await createBucket(ctx, { slug: 'my-first-bucket', visibility: 'private' })
    revalidatePath('/onboarding/checklist')
    return { ok: true, message: 'Bucket my-first-bucket created. It is private.' }
  })
}
