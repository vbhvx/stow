import { randomBytes } from 'node:crypto'
import * as OTPAuth from 'otpauth'
import QRCode from 'qrcode'
import { newId } from '@/lib/ids'
import { withGlobalTx } from '@/lib/db'
import { decrypt, encrypt, hashToken } from '@/lib/crypto'
import { DomainError } from '@/lib/errors'
import { enforceRateLimit } from '@/lib/rate-limit'
import { kv, safely } from '@/lib/integrations/kv'
import { append } from '@/modules/audit'
import { enqueue, drainSoon } from '@/modules/outbox'
import { issueOtp, verifyOtp } from './tokens'
import { otpMail } from './mail'

const totpFor = (secretBase32: string, email: string) =>
  new OTPAuth.TOTP({ issuer: 'Stow', label: email, algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(secretBase32) })

/** Accepts the current step and one either side; rejects a step that was already used. */
async function checkTotp(userId: string, secretBase32: string, email: string, code: string): Promise<boolean> {
  const clean = code.replace(/\s/g, '')
  if (!/^\d{6}$/.test(clean)) return false
  const delta = totpFor(secretBase32, email).validate({ token: clean, window: 1 })
  if (delta === null) return false
  const step = Math.floor(Date.now() / 30_000) + delta
  const key = `totp:${userId}:${step}`
  if (await safely(() => kv().get(key), null)) return false
  await safely(() => kv().set(key, '1', 120), undefined)
  return true
}

export async function beginTotpSetup(userId: string) {
  const u = await withGlobalTx((tx) => tx.one<any>(`SELECT email, totp_enabled_at FROM users WHERE id = $1`, [userId]), { readOnly: true })
  if (!u) throw new DomainError('NOT_FOUND', 'User not found')
  if (u.totp_enabled_at) throw new DomainError('CONFLICT', 'Authenticator app is already enabled.')
  const secret = new OTPAuth.Secret({ size: 20 }).base32
  await withGlobalTx((tx) => tx.query(`UPDATE users SET totp_secret_enc = $2 WHERE id = $1`, [userId, encrypt(secret)]))
  const uri = totpFor(secret, u.email).toString()
  return { secret, uri, qrDataUrl: await QRCode.toDataURL(uri, { margin: 1, width: 192 }) }
}

function newRecoveryCodes(): string[] {
  return Array.from({ length: 10 }, () => {
    const b = randomBytes(5).toString('hex')
    return `${b.slice(0, 5)}-${b.slice(5)}`
  })
}

const hashRecovery = (code: string) => hashToken(`recovery:${code.trim().toLowerCase()}`)

async function storeRecoveryCodes(tx: import('@/lib/db').Tx, userId: string): Promise<string[]> {
  const codes = newRecoveryCodes()
  await tx.query(`DELETE FROM recovery_codes WHERE user_id = $1`, [userId])
  for (const c of codes) await tx.query(`INSERT INTO recovery_codes (id, user_id, code_hash) VALUES ($1,$2,$3)`, [newId('rcv'), userId, hashRecovery(c)])
  return codes
}

export async function confirmTotpSetup(userId: string, code: string): Promise<string[]> {
  await enforceRateLimit('totp-setup', userId, 10, 600)
  return withGlobalTx(async (tx) => {
    const u = await tx.one<any>(`SELECT email, totp_secret_enc, totp_enabled_at FROM users WHERE id = $1 FOR UPDATE`, [userId])
    if (!u?.totp_secret_enc || u.totp_enabled_at) throw new DomainError('CONFLICT', 'Start setup again.')
    if (!(await checkTotp(userId, decrypt(u.totp_secret_enc), u.email, code))) throw new DomainError('VALIDATION', 'That code is not right. Check your authenticator app and try again.', { field: 'code' })
    await tx.query(`UPDATE users SET totp_enabled_at = now() WHERE id = $1`, [userId])
    const codes = await storeRecoveryCodes(tx, userId)
    await append(tx, { actorUserId: userId, action: 'mfa.totp_enabled' })
    return codes
  })
}

export async function regenerateRecoveryCodes(userId: string): Promise<string[]> {
  return withGlobalTx(async (tx) => {
    const codes = await storeRecoveryCodes(tx, userId)
    await append(tx, { actorUserId: userId, action: 'mfa.recovery_codes_regenerated' })
    return codes
  })
}

export async function recoveryCodesRemaining(userId: string): Promise<number> {
  const r = await withGlobalTx((tx) => tx.one<{ n: number }>(`SELECT count(*)::int AS n FROM recovery_codes WHERE user_id = $1 AND used_at IS NULL`, [userId]), { readOnly: true })
  return r?.n ?? 0
}

export async function disableTotp(userId: string) {
  await withGlobalTx(async (tx) => {
    await tx.query(`UPDATE users SET totp_secret_enc = NULL, totp_enabled_at = NULL WHERE id = $1`, [userId])
    await tx.query(`DELETE FROM recovery_codes WHERE user_id = $1`, [userId])
    await append(tx, { actorUserId: userId, action: 'mfa.totp_disabled' })
  })
}

export async function setEmailOtpEnabled(userId: string, enabled: boolean) {
  if (enabled) { const { assertEmailVerified } = await import('./index'); await assertEmailVerified(userId, 'turn on emailed codes') }
  await withGlobalTx(async (tx) => {
    await tx.query(`UPDATE users SET email_otp_enabled = $2 WHERE id = $1`, [userId, enabled])
    await append(tx, { actorUserId: userId, action: enabled ? 'mfa.email_otp_enabled' : 'mfa.email_otp_disabled' })
  })
}

export async function sendEmailOtp(userId: string) {
  await enforceRateLimit('otp-send', userId, 5, 600, { failOpen: false })
  await withGlobalTx(async (tx) => {
    const u = await tx.one<any>(`SELECT email FROM users WHERE id = $1`, [userId])
    if (!u) return
    const code = await issueOtp(tx, userId)
    await enqueue(tx, { topic: 'email.send', payload: otpMail(u.email, code) })
  })
  drainSoon()
}

export const verifyEmailOtpForUser = (userId: string, code: string) =>
  withGlobalTx((tx) => verifyOtp(tx, userId, code))

export type MfaMethod = 'totp' | 'email' | 'recovery'

/** Completes a pending login. 5 attempts per 10 minutes per user across all methods. */
export async function completeMfa(userId: string, sessionId: string, method: MfaMethod, code: string): Promise<void> {
  await enforceRateLimit('mfa', userId, 5, 600, { failOpen: false })
  const ok = await withGlobalTx(async (tx) => {
    const u = await tx.one<any>(`SELECT email, totp_secret_enc, totp_enabled_at, email_otp_enabled FROM users WHERE id = $1 FOR UPDATE`, [userId])
    if (!u) return false
    let good = false
    if (method === 'totp' && u.totp_enabled_at) good = await checkTotp(userId, decrypt(u.totp_secret_enc), u.email, code)
    else if (method === 'email') good = await verifyOtp(tx, userId, code)
    else if (method === 'recovery') {
      const r = await tx.query(`UPDATE recovery_codes SET used_at = now() WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL`, [userId, hashRecovery(code)])
      good = (r.rowCount ?? 0) > 0
      if (good) await append(tx, { actorUserId: userId, action: 'mfa.recovery_code_used' })
    }
    if (good) {
      await tx.query(`UPDATE sessions SET mfa_pending = false, reauth_at = now() WHERE id = $1 AND user_id = $2`, [sessionId, userId])
      await append(tx, { actorUserId: userId, action: 'auth.login', targetType: 'session', targetId: sessionId })
    }
    return good
  })
  if (!ok) throw new DomainError('UNAUTHENTICATED', 'That code is not valid. Check it and try again.', { field: 'code' })
}

export async function mfaStatus(userId: string) {
  const u = await withGlobalTx((tx) => tx.one<any>(`SELECT totp_enabled_at, email_otp_enabled FROM users WHERE id = $1`, [userId]), { readOnly: true })
  return { totp: !!u?.totp_enabled_at, emailOtp: !!u?.email_otp_enabled, recoveryRemaining: u?.totp_enabled_at ? await recoveryCodesRemaining(userId) : 0 }
}
