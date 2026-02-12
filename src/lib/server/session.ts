import 'server-only'
import { cache } from 'react'
import { cookies, headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { randomUUID } from 'node:crypto'
import { isProd } from '@/lib/env'
import { getSessionUser, revokeSessionByToken, type SessionInfo, type User } from '@/modules/identity'
import { listWorkspaces, loadUserCtx, type WorkspaceRow } from '@/modules/workspaces'
import type { Ctx, Permission } from '@/modules/workspaces/rbac'
import { can } from '@/modules/workspaces/rbac'

export const SESSION_COOKIE = () => (isProd() ? '__Host-stow_session' : 'stow_session')
export const WORKSPACE_COOKIE = 'stow_ws'
export const THEME_COOKIE = 'stow_theme'
export const INVITE_COOKIE = 'stow_invite'

export async function setSessionCookie(token: string) {
  const jar = await cookies()
  jar.set(SESSION_COOKIE(), token, { httpOnly: true, secure: isProd(), sameSite: 'lax', path: '/', maxAge: 30 * 86_400 })
}

export async function clearSessionCookie() {
  const jar = await cookies()
  const token = jar.get(SESSION_COOKIE())?.value
  if (token) await revokeSessionByToken(token).catch(() => {})
  jar.delete(SESSION_COOKIE())
  jar.delete(WORKSPACE_COOKIE)
}

/** The saved theme follows the person to a new browser: copy it into the cookie the root layout reads. */
export async function applyThemePreference(user: Pick<User, 'preferences'>) {
  const jar = await cookies()
  const t = user.preferences.theme
  if (t === 'light' || t === 'dark') jar.set(THEME_COOKIE, t, { path: '/', maxAge: 365 * 86_400, sameSite: 'lax' })
  else jar.delete(THEME_COOKIE)
}

export const getRequestMeta = cache(async () => {
  const h = await headers()
  const fwd = h.get('x-forwarded-for')?.split(',')[0]?.trim()
  return { ip: fwd || h.get('x-real-ip') || undefined, userAgent: h.get('user-agent') ?? undefined, requestId: h.get('x-request-id') ?? randomUUID() }
})

export const getAuth = cache(async (): Promise<{ user: User; session: SessionInfo } | null> => {
  const jar = await cookies()
  return getSessionUser(jar.get(SESSION_COOKIE())?.value)
})

/** Safe same-origin path for `?next=`: blocks protocol-relative and absolute URLs. */
export function safeNext(next: string | null | undefined, fallback = '/app'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\') || /[\r\n]/.test(next)) return fallback
  return next
}

export const ONBOARDING_STEPS = ['profile', 'preferences', 'workspace', 'checklist'] as const
export const normalizeStep = (step: string | null | undefined) => (ONBOARDING_STEPS.includes(step as never) ? (step as string) : 'profile')

export async function homeFor(user: User): Promise<string> {
  if (!user.onboardingDone) return `/onboarding/${normalizeStep(user.onboardingStep)}`
  return '/app'
}

/**
 * Gate for signed-in pages. Anonymous visitors go to /login (with a validated next), half-logged-in visitors to the code prompt,
 * people with unfinished onboarding to their onboarding step. An unverified email does NOT block: the shell shows a banner,
 * and only the actions that need a verified address refuse.
 */
export async function requireAuth(opts: { next?: string; allowUnfinishedOnboarding?: boolean } = {}) {
  const auth = await getAuth()
  const next = opts.next ?? '/app'
  if (!auth) redirect(`/login?next=${encodeURIComponent(safeNext(next))}`)
  if (auth.session.mfaPending) redirect(`/verify-otp?next=${encodeURIComponent(safeNext(next))}`)
  if (!auth.user.onboardingDone && !opts.allowUnfinishedOnboarding) redirect(`/onboarding/${normalizeStep(auth.user.onboardingStep)}`)
  return auth
}

export async function optionalAuth() {
  const auth = await getAuth()
  return auth && !auth.session.mfaPending ? auth : null
}

/** Picks the workspace: cookie, then last used, then first. Always one the user belongs to. */
export const currentWorkspace = cache(async (user: User): Promise<{ ctx: Ctx; all: WorkspaceRow[] } | null> => {
  const all = await listWorkspaces(user.id)
  if (!all.length) return null
  const jar = await cookies()
  const wanted = jar.get(WORKSPACE_COOKIE)?.value
  const pick = all.find((w) => w.id === wanted) ?? all.find((w) => w.id === user.lastWorkspaceId) ?? all[0]!
  const ctx = await loadUserCtx(user.id, pick.id, await getRequestMeta())
  return ctx ? { ctx, all } : null
})

/** Gate for /app pages. A missing workspace is a 404; a missing permission redirects to a forbidden page. */
export async function requireWorkspace(path = '/app', permission?: Permission) {
  const { user, session } = await requireAuth({ next: path })
  const w = await currentWorkspace(user)
  if (!w) notFound()
  if (permission && !can(w.ctx, permission)) redirect(`/app/forbidden?need=${encodeURIComponent(permission)}`)
  return { user, session, ctx: w.ctx, workspaces: w.all }
}

/** Same as requireWorkspace, for server actions. */
export async function workspaceForAction(permission?: Permission) {
  const auth = await getAuth()
  if (!auth || auth.session.mfaPending) redirect('/login')
  const w = await currentWorkspace(auth.user)
  if (!w) notFound()
  void permission
  return { user: auth.user, session: auth.session, ctx: w.ctx }
}
