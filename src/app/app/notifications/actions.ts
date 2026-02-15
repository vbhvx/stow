'use server'
import { revalidatePath } from 'next/cache'
import { markAllRead } from '@/modules/notifications'
import type { ActionState } from '@/lib/server/actions'
import { wact } from '@/app/_lib/act'

export async function markAllReadAction(): Promise<ActionState> {
  return wact(async ({ ctx, user }) => { await markAllRead(user.id, ctx.workspaceId); revalidatePath('/app', 'layout'); return { ok: true, message: 'All marked read.' } })
}
