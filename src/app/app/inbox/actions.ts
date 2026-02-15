'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createThread, reply, setThreadStatus } from '@/modules/inbox'
import type { ActionState } from '@/lib/server/actions'
import { field, wact } from '@/app/_lib/act'

export async function newThreadAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const id = await createThread(ctx, { subject: field(fd, 'subject'), body: field(fd, 'body') })
    revalidatePath('/app/inbox', 'layout')
    redirect(`/app/inbox/${id}`)
  })
}
export async function replyAction(threadId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await reply(ctx, threadId, field(fd, 'body')); revalidatePath('/app/inbox', 'layout'); return { ok: true, message: 'Sent.' } })
}
export async function threadStatusAction(threadId: string, status: 'open' | 'closed', _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await setThreadStatus(ctx, threadId, status); revalidatePath('/app/inbox', 'layout'); return { ok: true, message: status === 'closed' ? 'Conversation closed.' : 'Conversation reopened.' } })
}
