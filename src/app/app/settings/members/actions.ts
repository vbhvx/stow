'use server'
import { revalidatePath } from 'next/cache'
import { changeRole, invite, removeMember, revokeInvitation } from '@/modules/workspaces'
import { isRole } from '@/modules/workspaces/rbac'
import { DomainError } from '@/lib/errors'
import type { ActionState } from '@/lib/server/actions'
import { field, wact } from '@/app/_lib/act'

const refresh = () => revalidatePath('/app/settings/members')

export async function inviteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const role = field(fd, 'role')
    if (!isRole(role) || role === 'owner') throw new DomainError('VALIDATION', 'Choose admin, member or viewer.', { field: 'role' })
    const r = await invite(ctx, { email: field(fd, 'email'), role })
    refresh()
    return { ok: true, message: `Invitation sent. In development the email is in the dev inbox.`, data: { link: r.link } }
  })
}
export async function changeRoleAction(userId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => {
    const role = field(fd, 'role')
    if (!isRole(role)) throw new DomainError('VALIDATION', 'Unknown role.', { field: 'role' })
    await changeRole(ctx, userId, role)
    refresh()
    return { ok: true, message: 'Role changed.' }
  })
}
export async function removeMemberAction(userId: string, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await removeMember(ctx, userId); refresh(); return { ok: true, message: 'Removed.' } })
}
export async function revokeInvitationAction(id: string, _: ActionState, __: FormData): Promise<ActionState> {
  return wact(async ({ ctx }) => { await revokeInvitation(ctx, id); refresh(); return { ok: true, message: 'Invitation withdrawn.' } })
}
