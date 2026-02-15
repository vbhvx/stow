import 'server-only'
import { DomainError, isDomainError } from '@/lib/errors'
import { run, type ActionState } from '@/lib/server/actions'

/** "45 seconds", "about 5 minutes": retryAfter in plain words. */
export function waitText(seconds: number): string {
  const s = Math.max(1, Math.round(seconds))
  if (s < 60) return `${s} second${s === 1 ? '' : 's'}`
  const m = Math.ceil(s / 60)
  if (m < 60) return `about ${m} minute${m === 1 ? '' : 's'}`
  const h = Math.ceil(m / 60)
  return `about ${h} hour${h === 1 ? '' : 's'}`
}

/** Rewrites rate-limit and lockout errors so they say how long to wait. */
async function withWait<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (isDomainError(e) && typeof e.extra.retryAfter === 'number') {
      const w = waitText(e.extra.retryAfter)
      const msg = e.code === 'ACCOUNT_LOCKED'
        ? `Too many failed attempts on this account. Try again in ${w}, or reset your password.`
        : `Too many attempts. Try again in ${w}.`
      throw new DomainError(e.code, msg, e.extra)
    }
    throw e
  }
}

/** run() plus plain-words wait times. Use for every action in the auth, onboarding and account pages. */
export const act = (fn: () => Promise<ActionState | void>) => run(() => withWait(fn))

export const field = (fd: FormData, k: string) => String(fd.get(k) ?? '')

/** For workspace actions: resolves the signed-in person and their current workspace, then runs `fn`. */
export async function wact(fn: (a: { ctx: import('@/modules/workspaces/rbac').Ctx; user: import('@/modules/identity').User }) => Promise<ActionState | void>) {
  const { workspaceForAction } = await import('@/lib/server/session')
  return act(async () => {
    const { ctx, user } = await workspaceForAction()
    return fn({ ctx, user })
  })
}
