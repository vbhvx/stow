import * as OTPAuth from 'otpauth'
import { describe, expect, it } from 'vitest'
import { DomainError } from '@/lib/errors'
import { getSessionUser, login, requestPasswordReset, resetPassword, signup, verifyEmail, getUserById, changePassword } from '@/modules/identity'
import { beginTotpSetup, completeMfa, confirmTotpSetup } from '@/modules/identity/mfa'
import { listWorkspaces } from '@/modules/workspaces'
import { drainAll, PASSWORD, sql, uniq } from '../helpers'

const code = async (p: Promise<unknown>) => { try { await p } catch (e) { return (e as DomainError).code } return 'NO_ERROR' }
const ip = () => ({ ip: `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` })
const newUser = async () => { const email = `${uniq('i')}@example.test`; const r = await signup({ email, password: PASSWORD, displayName: 'Ida Test' }, ip()); return { ...r, email } }
const tokenFor = async (email: string, kind: 'verify-email' | 'reset-password') => {
  await drainAll()
  const m = await sql(`SELECT link FROM dev_mail WHERE to_email = $1 AND link LIKE $2 ORDER BY created_at DESC LIMIT 1`, [email, `%/${kind}?token=%`])
  return decodeURIComponent(m[0].link.split('token=')[1])
}

describe('accounts', () => {
  it('signup creates a user, a personal workspace on Free, and a session; email starts unverified', async () => {
    const u = await newUser()
    const ws = await listWorkspaces(u.userId)
    expect(ws).toHaveLength(1)
    expect(ws[0]).toMatchObject({ plan: 'free', role: 'owner' })
    expect((await getSessionUser(u.sessionToken))?.user.emailVerified).toBe(false)
    expect(await code(signup({ email: u.email, password: PASSWORD, displayName: 'Again' }, ip()))).toBe('CONFLICT')
    expect(await code(signup({ email: `${uniq('s')}@example.test`, password: 'short', displayName: 'Shorty' }, ip()))).toBe('VALIDATION')
  })
  it('verifies the email once from the dev-inbox link', async () => {
    const u = await newUser()
    const t = await tokenFor(u.email, 'verify-email')
    await verifyEmail(t)
    expect((await getUserById(u.userId))?.emailVerified).toBe(true)
    expect(await code(verifyEmail(t))).toBe('TOKEN_USED')
    expect(await code(verifyEmail('nope'))).toBe('TOKEN_INVALID')
  })
  it('locks after repeated failures and answers wrong email and wrong password alike', async () => {
    const u = await newUser()
    const msg = async (email: string, pw: string) => { try { await login({ email, password: pw }, {}) } catch (e) { return (e as DomainError).message } return '' }
    expect(await msg(u.email, 'wrong-password')).toBe(await msg(`${uniq('x')}@example.test`, 'wrong-password'))
    for (let i = 0; i < 5; i++) await msg(u.email, 'wrong-password-again')
    expect(await code(login({ email: u.email, password: PASSWORD }, {}))).toBe('ACCOUNT_LOCKED')
  })
  it('password reset works once, signs out every session, and the new password logs in', async () => {
    const u = await newUser()
    await requestPasswordReset(u.email, ip())
    const t = await tokenFor(u.email, 'reset-password')
    await resetPassword(t, 'a brand new passphrase', {})
    expect(await getSessionUser(u.sessionToken)).toBeNull()
    expect(await code(resetPassword(t, 'another passphrase', {}))).toBe('TOKEN_USED')
    expect((await login({ email: u.email, password: 'a brand new passphrase' }, {})).outcome).toBe('ok')
  })
  it('change password revokes other sessions', async () => {
    const u = await newUser()
    const other = await login({ email: u.email, password: PASSWORD }, {})
    const me = (await getSessionUser(u.sessionToken))!
    await changePassword(u.userId, PASSWORD, 'changed passphrase 1', me.session.id)
    expect(await getSessionUser(other.sessionToken)).toBeNull()
    expect(await getSessionUser(u.sessionToken)).not.toBeNull()
  })
  it('two-step sign-in with an authenticator app and a recovery code', async () => {
    const u = await newUser()
    const setup = await beginTotpSetup(u.userId)
    const totp = new OTPAuth.TOTP({ algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(setup.secret) })
    const codes = await confirmTotpSetup(u.userId, totp.generate())
    expect(codes).toHaveLength(10)
    const r = await login({ email: u.email, password: PASSWORD }, {})
    expect(r.outcome).toBe('mfa_required')
    const pending = (await getSessionUser(r.sessionToken))!
    expect(pending.session.mfaPending).toBe(true)
    await completeMfa(u.userId, pending.session.id, 'recovery', codes[0]!)
    expect((await getSessionUser(r.sessionToken))!.session.mfaPending).toBe(false)
    const r2 = await login({ email: u.email, password: PASSWORD }, {})
    const p2 = (await getSessionUser(r2.sessionToken))!
    expect(await code(completeMfa(u.userId, p2.session.id, 'recovery', codes[0]!))).toBe('UNAUTHENTICATED')
    expect(await code(completeMfa(u.userId, p2.session.id, 'totp', '000000'))).toBe('UNAUTHENTICATED')
  })
})
