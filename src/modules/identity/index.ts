import { newId } from '@/lib/ids'
import { tx as withGlobalTx, isUniqueViolation, type Tx } from '@/lib/db'
import { hashToken, randomToken } from '@/lib/crypto'
import { DomainError } from '@/lib/errors'
import { enforceRateLimit } from '@/lib/rate-limit'
import { append } from '@/modules/audit'
import { enqueue, drainSoon } from '@/modules/outbox'
import { createWorkspaceTx, reactivateOwnedWorkspaces } from '@/modules/workspaces'
import { assertNotBreached, assertPasswordPolicy, hashPassword, needsRehash, verifyPassword } from './password'
import { consumeToken, issueToken } from './tokens'
import { resetPasswordMail, verifyEmailMail } from './mail'

export interface ReqMeta { ip?: string; userAgent?: string; requestId?: string }

export interface User {
  id: string; email: string; displayName: string; emailVerified: boolean
  status: 'active' | 'deactivated' | 'deleted'
  hasPassword: boolean; totpEnabled: boolean; emailOtpEnabled: boolean
  preferences: UserPreferences; onboardingStep: string; onboardingDone: boolean
  lastWorkspaceId: string | null; locale: string; timezone: string; createdAt: Date
}

export interface UserPreferences {
  useCase?: 'app_assets' | 'user_uploads' | 'backups'
  theme?: 'system' | 'light' | 'dark'
  notifications?: { email: boolean; product: boolean; usageAlerts: boolean }
  /** Collected during onboarding and editable under Account, Profile. */
  profile?: { company?: string; jobRole?: string }
  /** Plan picked on the pricing page before signing up; applied when the first organization is created. */
  chosenPlan?: 'free' | 'pro' | 'team'
}

export const mapUser = (r: any): User => ({
  id: r.id, email: r.email, displayName: r.display_name, emailVerified: !!r.email_verified_at, status: r.status,
  hasPassword: !!r.password_hash, totpEnabled: !!r.totp_enabled_at, emailOtpEnabled: r.email_otp_enabled,
  preferences: r.preferences ?? {}, onboardingStep: r.onboarding_step, onboardingDone: !!r.onboarding_done_at,
  lastWorkspaceId: r.last_org_id, locale: r.locale, timezone: r.timezone, createdAt: r.created_at,
})

export const normalizeEmail = (e: string) => e.trim().toLowerCase()

const SESSION_IDLE_DAYS = 14
const SESSION_ABSOLUTE_DAYS = 30

// ------------------------------------------------------------------ sessions

export async function createSession(tx: Tx, userId: string, meta: ReqMeta, opts: { mfaPending?: boolean } = {}) {
  const token = randomToken(32)
  const id = newId('ses')
  await tx.query(
    `INSERT INTO sessions (id, user_id, token_hash, mfa_pending, ip, user_agent, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6, now() + ($7 || ' days')::interval)`,
    [id, userId, hashToken(token), !!opts.mfaPending, meta.ip ?? null, meta.userAgent?.slice(0, 300) ?? null, String(SESSION_IDLE_DAYS)],
  )
  return { id, token }
}

export interface SessionInfo { id: string; mfaPending: boolean; createdAt: Date; reauthAt: Date | null }

export async function getSessionUser(rawToken: string | undefined): Promise<{ user: User; session: SessionInfo } | null> {
  if (!rawToken) return null
  return withGlobalTx(async (tx) => {
    const r = await tx.one<any>(
      `SELECT s.id AS sid, s.mfa_pending, s.created_at AS s_created, s.last_seen_at, s.reauth_at, u.*
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()
          AND s.created_at > now() - ($2 || ' days')::interval AND u.status = 'active'`,
      [hashToken(rawToken), String(SESSION_ABSOLUTE_DAYS)])
    if (!r) return null
    if (Date.now() - new Date(r.last_seen_at).getTime() > 5 * 60_000) {
      await tx.query(
        `UPDATE sessions SET last_seen_at = now(), expires_at = LEAST(now() + ($2 || ' days')::interval, created_at + ($3 || ' days')::interval) WHERE id = $1`,
        [r.sid, String(SESSION_IDLE_DAYS), String(SESSION_ABSOLUTE_DAYS)])
    }
    return { user: mapUser(r), session: { id: r.sid, mfaPending: r.mfa_pending, createdAt: r.s_created, reauthAt: r.reauth_at } }
  })
}

export async function revokeSessionByToken(rawToken: string) {
  await withGlobalTx(async (tx) => {
    const r = await tx.one<{ user_id: string }>(`UPDATE sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL RETURNING user_id`, [hashToken(rawToken)])
    if (r) await append(tx, { actorUserId: r.user_id, action: 'auth.logout' })
  })
}

export interface SessionRow { id: string; ip: string | null; userAgent: string | null; createdAt: Date; lastSeenAt: Date; current: boolean }
export async function listSessions(userId: string, currentId: string): Promise<SessionRow[]> {
  const rows = await withGlobalTx((tx) => tx.rows(`SELECT * FROM sessions WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now() AND mfa_pending = false ORDER BY last_seen_at DESC`, [userId]), { readOnly: true })
  return rows.map((r) => ({ id: r.id, ip: r.ip, userAgent: r.user_agent, createdAt: r.created_at, lastSeenAt: r.last_seen_at, current: r.id === currentId }))
}

export async function revokeSession(userId: string, sessionId: string) {
  await withGlobalTx(async (tx) => {
    const r = await tx.query(`UPDATE sessions SET revoked_at = now() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`, [sessionId, userId])
    if (r.rowCount) await append(tx, { actorUserId: userId, action: 'session.revoked', targetType: 'session', targetId: sessionId })
  })
}

export async function revokeOtherSessions(userId: string, keepId: string) {
  await withGlobalTx(async (tx) => {
    await tx.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL`, [userId, keepId])
    await append(tx, { actorUserId: userId, action: 'session.revoked_all_others' })
  })
}

export const revokeAllSessions = (tx: Tx, userId: string) =>
  tx.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [userId])

// ------------------------------------------------------------------ signup & verification

export async function signup(input: { email: string; password: string; displayName: string; plan?: string }, meta: ReqMeta) {
  const email = normalizeEmail(input.email)
  const email0 = email.split('@')[0] ?? 'there'
  const name = input.displayName.trim() || email0.slice(0, 80)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new DomainError('VALIDATION', 'Enter a valid email address.', { field: 'email' })
  if (!name || name.length > 80) throw new DomainError('VALIDATION', 'Enter your name (up to 80 characters).', { field: 'displayName' })
  if (meta.ip) await enforceRateLimit('auth', meta.ip, 10, 60, { failOpen: false })
  assertPasswordPolicy(input.password)
  await assertNotBreached(input.password)
  const passwordHash = await hashPassword(input.password)
  const id = newId('usr')
  try {
    return await withGlobalTx(async (tx) => {
      const chosen = input.plan === 'pro' || input.plan === 'team' ? input.plan : undefined
      await tx.query(`INSERT INTO users (id, email, password_hash, display_name, preferences) VALUES ($1,$2,$3,$4,$5)`, [id, email, passwordHash, name, JSON.stringify(chosen ? { chosenPlan: chosen } : {})])
      const ws = await createWorkspaceTx(tx, id, { name: `${name.split(/\s+/)[0]}'s workspace` }, { ip: meta.ip, requestId: meta.requestId })
      await tx.query(`UPDATE users SET last_org_id = $2 WHERE id = $1`, [id, ws.id])
      const token = await issueToken(tx, id, 'verify')
      await enqueue(tx, { topic: 'email.send', payload: verifyEmailMail(email, name, token) })
      await append(tx, { actorUserId: id, action: 'account.created', ip: meta.ip, requestId: meta.requestId })
      const session = await createSession(tx, id, meta)
      return { userId: id, sessionToken: session.token }
    })
  } catch (e) {
    if (isUniqueViolation(e)) throw new DomainError('CONFLICT', 'An account with that email already exists. Log in instead.', { field: 'email' })
    throw e
  } finally { drainSoon() }
}

export async function verifyEmail(rawToken: string) {
  return withGlobalTx(async (tx) => {
    const userId = await consumeToken(tx, 'verify', rawToken)
    await tx.query(`UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1`, [userId])
    await append(tx, { actorUserId: userId, action: 'account.email_verified' })
    return userId
  })
}

export async function resendVerification(userId: string) {
  await enforceRateLimit('verify-resend', userId, 3, 600)
  await withGlobalTx(async (tx) => {
    const u = await tx.one<any>(`SELECT email, display_name, email_verified_at FROM users WHERE id = $1`, [userId])
    if (!u || u.email_verified_at) return
    const token = await issueToken(tx, userId, 'verify')
    await enqueue(tx, { topic: 'email.send', payload: verifyEmailMail(u.email, u.display_name, token) })
  })
  drainSoon()
}

// ------------------------------------------------------------------ login

export type LoginOutcome =
  | { outcome: 'ok'; sessionToken: string; userId: string }
  | { outcome: 'mfa_required'; sessionToken: string; userId: string }

const GENERIC_LOGIN_ERROR = 'Email or password is incorrect.'

export async function login(input: { email: string; password: string; reactivate?: boolean }, meta: ReqMeta): Promise<LoginOutcome> {
  const email = normalizeEmail(input.email)
  if (meta.ip) await enforceRateLimit('auth', meta.ip, 10, 60, { failOpen: false })
  await enforceRateLimit('login-email', email, 10, 900, { failOpen: false })
  const u = await withGlobalTx((tx) => tx.one<any>(`SELECT * FROM users WHERE email = $1 AND status IN ('active','deactivated')`, [email]), { readOnly: true })
  if (u?.locked_until && new Date(u.locked_until) > new Date()) {
    throw new DomainError('ACCOUNT_LOCKED', 'Too many failed attempts. Try again later or reset your password.', { retryAfter: Math.ceil((new Date(u.locked_until).getTime() - Date.now()) / 1000) })
  }
  const ok = await verifyPassword(u?.password_hash ?? null, input.password)
  if (!u || !ok) {
    if (u) {
      await withGlobalTx(async (tx) => {
        const n = u.failed_login_count + 1
        // Progressive lockout: from the 5th failure lock for 1, 2, 4... minutes (cap 60).
        const lockMinutes = n >= 5 ? Math.min(60, 2 ** (n - 5)) : 0
        await tx.query(`UPDATE users SET failed_login_count = $2, locked_until = CASE WHEN $3 > 0 THEN now() + ($3 || ' minutes')::interval ELSE locked_until END WHERE id = $1`, [u.id, n, String(lockMinutes)])
        await append(tx, { actorUserId: u.id, action: 'auth.login_failed', ip: meta.ip })
      })
    }
    throw new DomainError('UNAUTHENTICATED', GENERIC_LOGIN_ERROR)
  }
  // The password is correct, so it is safe to say the account is deactivated. Coming back is an explicit choice.
  if (u.status === 'deactivated' && !input.reactivate) {
    throw new DomainError('ACCOUNT_DEACTIVATED', 'This account is deactivated. Your data is kept, and you can reactivate it now.')
  }
  return withGlobalTx(async (tx) => {
    if (needsRehash(u.password_hash)) await tx.query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [u.id, await hashPassword(input.password)])
    const reactivated = u.status === 'deactivated'
    await tx.query(`UPDATE users SET failed_login_count = 0, locked_until = NULL, status = CASE WHEN status = 'deactivated' THEN 'active' ELSE status END, deactivated_at = NULL WHERE id = $1`, [u.id])
    const mfa = !!u.totp_enabled_at || u.email_otp_enabled
    const session = await createSession(tx, u.id, meta, { mfaPending: mfa })
    if (reactivated) { await reactivateOwnedWorkspaces(tx, u.id); await append(tx, { actorUserId: u.id, action: 'account.reactivated', ip: meta.ip }) }
    await append(tx, { actorUserId: u.id, action: mfa ? 'auth.password_ok_mfa_pending' : 'auth.login', ip: meta.ip, requestId: meta.requestId })
    return { outcome: mfa ? 'mfa_required' : 'ok', sessionToken: session.token, userId: u.id } as LoginOutcome
  })
}

// ------------------------------------------------------------------ password reset

export async function requestPasswordReset(emailRaw: string, meta: ReqMeta) {
  const email = normalizeEmail(emailRaw)
  if (meta.ip) await enforceRateLimit('auth', meta.ip, 10, 60, { failOpen: false })
  await enforceRateLimit('reset-email', email, 3, 3600, { failOpen: false })
  // Always the same outcome and similar work, so the response never reveals whether the address exists.
  await withGlobalTx(async (tx) => {
    const u = await tx.one<any>(`SELECT id FROM users WHERE email = $1 AND status IN ('active','deactivated')`, [email])
    if (!u) return
    const token = await issueToken(tx, u.id, 'reset')
    await enqueue(tx, { topic: 'email.send', payload: resetPasswordMail(email, token) })
    await append(tx, { actorUserId: u.id, action: 'auth.password_reset_requested', ip: meta.ip })
  })
  drainSoon()
}

export async function resetPassword(rawToken: string, newPassword: string, meta: ReqMeta) {
  assertPasswordPolicy(newPassword)
  await assertNotBreached(newPassword)
  const hash = await hashPassword(newPassword)
  await withGlobalTx(async (tx) => {
    const userId = await consumeToken(tx, 'reset', rawToken)
    // A reset proves control of the inbox, so it also verifies the address.
    await tx.query(`UPDATE users SET password_hash = $2, failed_login_count = 0, locked_until = NULL, email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1`, [userId, hash])
    await revokeAllSessions(tx, userId)
    await append(tx, { actorUserId: userId, action: 'auth.password_reset', ip: meta.ip })
  })
}

export async function changePassword(userId: string, current: string, next: string, keepSessionId: string) {
  assertPasswordPolicy(next)
  await assertNotBreached(next)
  await withGlobalTx(async (tx) => {
    const u = await tx.one<any>(`SELECT password_hash FROM users WHERE id = $1 FOR UPDATE`, [userId])
    if (!(await verifyPassword(u?.password_hash ?? null, current))) throw new DomainError('UNAUTHENTICATED', 'Current password is incorrect.', { field: 'current' })
    await tx.query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [userId, await hashPassword(next)])
    await tx.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL`, [userId, keepSessionId])
    await append(tx, { actorUserId: userId, action: 'auth.password_changed' })
  })
}

// ------------------------------------------------------------------ re-authentication for sensitive actions

export const REAUTH_WINDOW_MS = 10 * 60_000
export const hasRecentAuth = (s: SessionInfo) => !!s.reauthAt && Date.now() - s.reauthAt.getTime() < REAUTH_WINDOW_MS || Date.now() - s.createdAt.getTime() < REAUTH_WINDOW_MS

export function requireRecentAuth(s: SessionInfo) {
  if (!hasRecentAuth(s)) throw new DomainError('REAUTH_REQUIRED', 'Confirm it is you to continue.')
}

/**
 * Password confirmation for destructive actions (archive or delete an org, deactivate or delete an account).
 * Accounts without a password (OAuth only) confirm with an emailed code instead.
 */
export async function confirmCredential(user: User, credential: string, scope = 'confirm') {
  await enforceRateLimit(scope, user.id, 5, 600, { failOpen: false })
  if (!credential) throw new DomainError('PASSWORD_REQUIRED', user.hasPassword ? 'Enter your password to confirm.' : 'Enter the emailed code to confirm.', { field: 'password' })
  if (user.hasPassword) {
    const row = await withGlobalTx((tx) => tx.one<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id = $1`, [user.id]), { readOnly: true })
    if (!(await verifyPassword(row?.password_hash ?? null, credential))) throw new DomainError('UNAUTHENTICATED', 'Password is incorrect.', { field: 'password' })
  } else {
    const { verifyEmailOtpForUser } = await import('./mfa')
    if (!(await verifyEmailOtpForUser(user.id, credential))) throw new DomainError('UNAUTHENTICATED', 'That code is not valid.', { field: 'password' })
  }
}

export async function reauthenticate(user: User, sessionId: string, credential: string) {
  await confirmCredential(user, credential, 'reauth')
  await withGlobalTx((tx) => tx.query(`UPDATE sessions SET reauth_at = now() WHERE id = $1`, [sessionId]))
}

/** API keys, emailed codes and organizations need a verified address. */
export async function assertEmailVerified(userId: string, what: string) {
  const r = await withGlobalTx((tx) => tx.one<{ email_verified_at: Date | null }>(`SELECT email_verified_at FROM users WHERE id = $1`, [userId]), { readOnly: true })
  if (!r?.email_verified_at) throw new DomainError('EMAIL_NOT_VERIFIED', `Verify your email address to ${what}.`)
}

// ------------------------------------------------------------------ profile

export async function updateProfile(userId: string, input: { displayName: string; locale?: string; timezone?: string }) {
  const name = input.displayName.trim()
  if (!name || name.length > 80) throw new DomainError('VALIDATION', 'Name must be 1 to 80 characters.', { field: 'displayName' })
  await withGlobalTx(async (tx) => {
    await tx.query(`UPDATE users SET display_name = $2, locale = COALESCE($3, locale), timezone = COALESCE($4, timezone) WHERE id = $1`, [userId, name, input.locale ?? null, input.timezone ?? null])
    await append(tx, { actorUserId: userId, action: 'profile.updated' })
  })
}

export async function updatePreferences(userId: string, prefs: UserPreferences) {
  await withGlobalTx((tx) => tx.query(`UPDATE users SET preferences = preferences || $2::jsonb WHERE id = $1`, [userId, JSON.stringify(prefs)]))
}

export async function setOnboardingStep(userId: string, step: string, done = false) {
  await withGlobalTx((tx) => tx.query(`UPDATE users SET onboarding_step = $2, onboarding_done_at = CASE WHEN $3 THEN COALESCE(onboarding_done_at, now()) ELSE onboarding_done_at END WHERE id = $1`, [userId, step, done]))
}

export async function getUserById(id: string): Promise<User | null> {
  const r = await withGlobalTx((tx) => tx.one(`SELECT * FROM users WHERE id = $1`, [id]), { readOnly: true })
  return r ? mapUser(r) : null
}

