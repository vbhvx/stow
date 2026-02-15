'use server'
import { revalidatePath } from 'next/cache'
import { addCard, removeCard, setDefaultCard } from '@/modules/billing'
import type { ActionState } from '@/lib/server/actions'
import { field, wact } from '@/app/_lib/act'

const refresh = () => revalidatePath('/app/settings', 'layout')

export async function addCardAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    await addCard(ctx, { number: field(fd, 'number'), expMonth: Number(field(fd, 'month')), expYear: Number(field(fd, 'year')) })
    refresh()
    return { ok: true, message: 'Card saved (simulated). Only the brand and last four digits are kept.' }
  })
}
export async function removeCardAction(id: string, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await removeCard(ctx, id); refresh(); return { ok: true, message: 'Card removed.' } })
}
export async function defaultCardAction(id: string, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await setDefaultCard(ctx, id); refresh(); return { ok: true, message: 'Default card changed.' } })
}
