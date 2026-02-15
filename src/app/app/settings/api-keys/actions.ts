'use server'
import { revalidatePath } from 'next/cache'
import { revokeKey, createKey } from '@/modules/apikeys'
import { DomainError } from '@/lib/errors'
import type { ActionState } from '@/lib/server/actions'
import { field, wact } from '@/app/_lib/act'

export async function createKeyAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const permission = field(fd, 'permission')
    if (permission !== 'read' && permission !== 'write' && permission !== 'admin') throw new DomainError('VALIDATION', 'Choose read, write or admin.', { field: 'permission' })
    const days = field(fd, 'days')
    const k = await createKey(ctx, { name: field(fd, 'name'), permission, bucketIds: fd.getAll('bucket').map(String).filter(Boolean), expiresInDays: days ? Number(days) : null })
    revalidatePath('/app/settings/api-keys')
    return { ok: true, message: 'Key created. Copy it now: it is never shown again.', data: { key: k.key } }
  })
}
export async function revokeKeyAction(id: string, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await revokeKey(ctx, id); revalidatePath('/app/settings/api-keys'); return { ok: true, message: 'Key revoked. It stopped working at once.' } })
}
