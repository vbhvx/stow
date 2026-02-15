'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { DomainError } from '@/lib/errors'
import { env } from '@/lib/env'
import { createBucket, deleteBucket, getBucket, updateBucket } from '@/modules/buckets'
import { deleteObject, getObject, restoreObject, updateObject } from '@/modules/objects'
import { addBucketRule, getObjectPolicy, removeRule, setObjectPolicy, type RuleInput } from '@/modules/policies'
import { createLink, revokeLink } from '@/modules/links'
import type { ActionState } from '@/lib/server/actions'
import { field, wact } from '@/app/_lib/act'

const refresh = () => revalidatePath('/app/storage', 'layout')

const num = (v: string): number | null => (v.trim() === '' ? null : Number(v))

function mimeList(v: string): string[] {
  return v.split(/[\s,]+/).map((s) => s.trim().toLowerCase()).filter(Boolean)
}

export async function createBucketAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const mb = num(field(fd, 'maxMb'))
    const days = num(field(fd, 'ttlDays'))
    const b = await createBucket(ctx, {
      slug: field(fd, 'slug').trim().toLowerCase(), visibility: field(fd, 'visibility') === 'public_read' ? 'public_read' : 'private',
      maxObjectBytes: mb ? Math.round(mb * 1024 * 1024) : null, allowedMime: mimeList(field(fd, 'mime')), defaultTtlSeconds: days ? Math.round(days * 86_400) : null,
    })
    refresh()
    redirect(`/app/storage/${b.slug}`)
  })
}

export async function updateBucketAction(bucketId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const mb = num(field(fd, 'maxMb'))
    const days = num(field(fd, 'ttlDays'))
    const b = await updateBucket(ctx, bucketId, {
      visibility: field(fd, 'visibility') === 'public_read' ? 'public_read' : 'private',
      maxObjectBytes: mb ? Math.round(mb * 1024 * 1024) : null, allowedMime: mimeList(field(fd, 'mime')), defaultTtlSeconds: days ? Math.round(days * 86_400) : null,
    })
    refresh()
    return { ok: true, message: `Saved ${b.slug}.` }
  })
}

export async function deleteBucketAction(bucketId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const b = await getBucket(ctx, bucketId)
    if (field(fd, 'confirm') !== b.slug) throw new DomainError('VALIDATION', `Type ${b.slug} to confirm.`, { field: 'confirm' })
    await deleteBucket(ctx, bucketId, { force: field(fd, 'force') === '1' })
    refresh()
    redirect('/app/storage')
  })
}

export async function addBucketRuleAction(bucketId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const principalType = field(fd, 'principalType') as RuleInput['principalType']
    await addBucketRule(ctx, bucketId, {
      effect: field(fd, 'effect') === 'deny' ? 'deny' : 'allow', principalType, principalRef: principalType === 'any' ? '*' : field(fd, 'principalRef').trim(),
      actions: fd.getAll('actions').map(String), prefix: field(fd, 'prefix').trim() || undefined,
    })
    refresh()
    return { ok: true, message: 'Rule added.' }
  })
}

export async function removeRuleAction(ruleId: string, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await removeRule(ctx, ruleId); refresh(); return { ok: true, message: 'Rule removed.' } })
}

function parseMetadata(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const t = line.trim()
    if (!t) continue
    const i = t.indexOf('=')
    if (i < 1) throw new DomainError('VALIDATION', `Write each metadata line as key=value. "${t.slice(0, 30)}" has no equals sign.`, { field: 'metadata' })
    out[t.slice(0, i).trim()] = t.slice(i + 1).trim()
  }
  return out
}

export async function updateObjectAction(objectId: string, version: number, _: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const exp = field(fd, 'expiresAt')
    await updateObject(ctx, objectId, {
      metadata: parseMetadata(field(fd, 'metadata')), tags: field(fd, 'tags').split(',').map((t) => t.trim()).filter(Boolean),
      expiresAt: exp ? new Date(exp).toISOString() : null,
    }, { ifVersion: version })
    refresh()
    return { ok: true, message: 'Saved.' }
  })
}

export async function deleteObjectAction(objectId: string, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const o = await getObject(ctx, objectId)
    await deleteObject(ctx, objectId)
    refresh()
    redirect(`/app/storage/${o.bucketSlug}`)
  })
}

export async function deleteObjectsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const ids = field(fd, 'ids').split(',').filter(Boolean).slice(0, 200)
    let n = 0
    for (const id of ids) { try { await deleteObject(ctx, id); n++ } catch (e) { if (!(e instanceof DomainError)) throw e } }
    refresh()
    return { ok: true, message: `${n} of ${ids.length} deleted. They stay recoverable for 7 days.` }
  })
}

export async function restoreObjectAction(objectId: string, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await restoreObject(ctx, objectId); refresh(); return { ok: true, message: 'Restored.' } })
}

export async function setAccessModeAction(objectId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const cur = await getObjectPolicy(ctx, objectId)
    await setObjectPolicy(ctx, objectId, { accessMode: field(fd, 'accessMode') === 'owner' ? 'owner' : 'workspace', rules: cur.rules.map(toInput) })
    refresh()
    return { ok: true, message: 'Access mode saved.' }
  })
}

const toInput = (r: { effect: 'allow' | 'deny'; principalType: RuleInput['principalType']; principalRef: string; actions: string[] }): RuleInput => ({ effect: r.effect, principalType: r.principalType, principalRef: r.principalRef, actions: r.actions })

export async function addObjectRuleAction(objectId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const cur = await getObjectPolicy(ctx, objectId)
    const principalType = field(fd, 'principalType') as RuleInput['principalType']
    await setObjectPolicy(ctx, objectId, {
      accessMode: cur.accessMode,
      rules: [...cur.rules.map(toInput), { effect: field(fd, 'effect') === 'deny' ? 'deny' : 'allow', principalType, principalRef: principalType === 'any' ? '*' : field(fd, 'principalRef').trim(), actions: fd.getAll('actions').map(String) }],
    })
    refresh()
    return { ok: true, message: 'Rule added.' }
  })
}

export async function removeObjectRuleAction(objectId: string, ruleId: string, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const cur = await getObjectPolicy(ctx, objectId)
    await setObjectPolicy(ctx, objectId, { accessMode: cur.accessMode, rules: cur.rules.filter((r) => r.id !== ruleId).map(toInput) })
    refresh()
    return { ok: true, message: 'Rule removed.' }
  })
}

export async function createLinkAction(objectId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const unit = Number(field(fd, 'unit') || 60)
    const amount = Number(field(fd, 'amount') || 60)
    const max = num(field(fd, 'maxDownloads'))
    const l = await createLink(ctx, objectId, {
      ttlSeconds: Math.round(amount * unit), maxDownloads: max, disposition: field(fd, 'disposition') === 'inline' ? 'inline' : 'attachment',
      ipAllow: field(fd, 'ipAllow').split(/[\s,]+/).filter(Boolean), label: field(fd, 'label') || null,
    })
    refresh()
    revalidatePath('/app/links')
    return { ok: true, message: 'Link created. Copy it now: the full address is shown only here.', data: { url: `${env().APP_URL}${l.path}`, path: l.path, expiresAt: l.expiresAt.toISOString() } }
  })
}

export async function revokeLinkAction(linkId: string, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await revokeLink(ctx, linkId); refresh(); revalidatePath('/app/links'); return { ok: true, message: 'Link revoked. It stopped working at once.' } })
}

export async function linkUrlAction(linkId: string): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const { getLinkPath } = await import('@/modules/links')
    return { ok: true, data: { url: `${env().APP_URL}${await getLinkPath(ctx, linkId)}` } }
  })
}
