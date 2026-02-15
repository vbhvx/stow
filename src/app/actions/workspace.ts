'use server'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getAuth, getRequestMeta, WORKSPACE_COOKIE } from '@/lib/server/session'
import { createWorkspace, loadUserCtx } from '@/modules/workspaces'
import { assertEmailVerified } from '@/modules/identity'
import { tx } from '@/lib/db'
import { run, type ActionState } from '@/lib/server/actions'
import { field } from '@/app/_lib/act'

async function remember(userId: string, workspaceId: string) {
  ;(await cookies()).set(WORKSPACE_COOKIE, workspaceId, { path: '/', sameSite: 'lax', httpOnly: true, maxAge: 365 * 86_400 })
  await tx((t) => t.query(`UPDATE users SET last_org_id = $2 WHERE id = $1`, [userId, workspaceId]))
}

/** Switching is only possible to a workspace you belong to; anything else is a 404-style failure. */
export async function switchWorkspaceAction(workspaceId: string): Promise<void> {
  const auth = await getAuth()
  if (!auth || auth.session.mfaPending) redirect('/login')
  const ctx = await loadUserCtx(auth.user.id, workspaceId)
  if (!ctx) redirect('/app')
  await remember(auth.user.id, ctx.workspaceId)
  redirect('/app')
}

export async function createWorkspaceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const auth = await getAuth()
    if (!auth || auth.session.mfaPending) redirect('/login')
    await assertEmailVerified(auth.user.id, 'create a workspace')
    const meta = await getRequestMeta()
    const w = await createWorkspace(auth.user.id, { name: field(fd, 'name') }, meta)
    await remember(auth.user.id, w.id)
    redirect('/app')
  })
}

