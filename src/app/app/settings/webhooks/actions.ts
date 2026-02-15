'use server'
import { revalidatePath } from 'next/cache'
import { createEndpoint, deleteEndpoint, sendTest, updateEndpoint } from '@/modules/webhooks'
import { drainSoon } from '@/modules/outbox'
import type { ActionState } from '@/lib/server/actions'
import { field, wact } from '@/app/_lib/act'

export async function createWebhookAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const e = await createEndpoint(ctx, { url: field(fd, 'url').trim(), events: fd.getAll('events').map(String) })
    revalidatePath('/app/settings/webhooks')
    return { ok: true, message: 'Endpoint added. Copy the signing secret now: it is never shown again.', data: { secret: e.secret } }
  })
}
export async function toggleWebhookAction(id: string, enabled: boolean, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await updateEndpoint(ctx, id, { enabled }); revalidatePath('/app/settings/webhooks'); return { ok: true, message: enabled ? 'Endpoint turned on.' : 'Endpoint paused.' } })
}
export async function deleteWebhookAction(id: string, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await deleteEndpoint(ctx, id); revalidatePath('/app/settings/webhooks'); return { ok: true, message: 'Endpoint removed.' } })
}
export async function testWebhookAction(id: string, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await sendTest(ctx, id); drainSoon(); revalidatePath('/app/settings/webhooks'); return { ok: true, message: 'Test event queued. It is delivered within a minute.' } })
}
