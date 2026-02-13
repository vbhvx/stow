import { createHash, randomBytes } from 'node:crypto'
import { newId } from '@/lib/ids'
import { env } from '@/lib/env'
import { withGlobalTx } from '@/lib/db'
import { DomainError } from '@/lib/errors'
import { append } from '@/modules/audit'
import { createWorkspaceTx, reactivateOwnedWorkspaces } from '@/modules/workspaces'
import { createSession, mapUser, normalizeEmail, revokeAllSessions, type ReqMeta } from './index'

export type OAuthProvider = 'google' | 'github'

interface ProviderConfig { clientId: string; clientSecret: string }
function config(p: OAuthProvider): ProviderConfig | null {
  const e = env()
  const [id, secret] = p === 'google' ? [e.GOOGLE_CLIENT_ID, e.GOOGLE_CLIENT_SECRET] : [e.GITHUB_CLIENT_ID, e.GITHUB_CLIENT_SECRET]
  return id && secret ? { clientId: id, clientSecret: secret } : null
}

/** A provider's button is shown only when both its id and secret are configured. */
export const enabledProviders = (): OAuthProvider[] => (['google', 'github'] as const).filter((p) => config(p))

export const redirectUri = (p: OAuthProvider) => `${env().APP_URL}/api/auth/oauth/${p}/callback`

const b64 = (b: Buffer) => b.toString('base64url')

export function newPkce() {
  const verifier = b64(randomBytes(48))
  return { verifier, challenge: b64(createHash('sha256').update(verifier).digest()), state: b64(randomBytes(24)), nonce: b64(randomBytes(16)) }
}

export function authorizeUrl(p: OAuthProvider, pk: { challenge: string; state: string; nonce: string }): string {
  const c = config(p)
  if (!c) throw new DomainError('NOT_FOUND', 'This sign-in method is not configured.')
  const u = new URL(p === 'google' ? 'https://accounts.google.com/o/oauth2/v2/auth' : 'https://github.com/login/oauth/authorize')
  u.searchParams.set('client_id', c.clientId)
  u.searchParams.set('redirect_uri', redirectUri(p))
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('state', pk.state)
  u.searchParams.set('code_challenge', pk.challenge)
  u.searchParams.set('code_challenge_method', 'S256')
  if (p === 'google') { u.searchParams.set('scope', 'openid email profile'); u.searchParams.set('nonce', pk.nonce) }
  else u.searchParams.set('scope', 'read:user user:email')
  return u.toString()
}

export interface OAuthProfile { provider: OAuthProvider; sub: string; email: string; emailVerified: boolean; name: string }

async function json(res: Response) {
  if (!res.ok) throw new DomainError('UNAUTHENTICATED', 'The sign-in provider rejected the request.')
  return res.json() as Promise<any>
}

export async function exchangeCode(p: OAuthProvider, code: string, verifier: string, nonce: string): Promise<OAuthProfile> {
  const c = config(p)
  if (!c) throw new DomainError('NOT_FOUND', 'This sign-in method is not configured.')
  const body = new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, code, redirect_uri: redirectUri(p), grant_type: 'authorization_code', code_verifier: verifier })
  const sig = AbortSignal.timeout(10_000)
  if (p === 'google') {
    const tok = await json(await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body, signal: sig }))
    // The id_token came straight from Google's token endpoint over TLS; still check the nonce claim.
    const claims = JSON.parse(Buffer.from(String(tok.id_token).split('.')[1] ?? '', 'base64url').toString('utf8') || '{}')
    if (claims.nonce !== nonce) throw new DomainError('UNAUTHENTICATED', 'Sign-in could not be verified. Try again.')
    const info = await json(await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tok.access_token}` }, signal: sig }))
    return { provider: p, sub: String(info.sub), email: normalizeEmail(info.email ?? ''), emailVerified: info.email_verified === true, name: info.name || info.email }
  }
  const tok = await json(await fetch('https://github.com/login/oauth/access_token', { method: 'POST', headers: { Accept: 'application/json' }, body, signal: sig }))
  const auth = { Authorization: `Bearer ${tok.access_token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'stow' }
  const user = await json(await fetch('https://api.github.com/user', { headers: auth, signal: sig }))
  const emails = (await json(await fetch('https://api.github.com/user/emails', { headers: auth, signal: sig }))) as { email: string; primary: boolean; verified: boolean }[]
  const primary = emails.find((e) => e.primary && e.verified) ?? emails.find((e) => e.verified)
  return { provider: p, sub: String(user.id), email: normalizeEmail(primary?.email ?? ''), emailVerified: !!primary, name: user.name || user.login }
}

/**
 * Maps a provider identity to a user. Only a provider-verified email may be used to link to an existing account.
 * If that existing account never verified its address, its password is cleared so a squatter cannot keep access.
 */
export async function signInWithOAuth(profile: OAuthProfile, meta: ReqMeta): Promise<{ sessionToken: string; userId: string; isNew: boolean }> {
  if (!profile.emailVerified || !profile.email) throw new DomainError('EMAIL_NOT_VERIFIED', 'Your provider account has no verified email address, so it cannot be used to sign in.')
  return withGlobalTx(async (tx) => {
    const linked = await tx.one<any>(`SELECT u.* FROM oauth_accounts o JOIN users u ON u.id = o.user_id WHERE o.provider = $1 AND o.provider_account_id = $2`, [profile.provider, profile.sub])
    let user = linked
    let isNew = false
    if (!user) {
      const existing = await tx.one<any>(`SELECT * FROM users WHERE email = $1 AND status <> 'deleted' FOR UPDATE`, [profile.email])
      if (existing) {
        user = existing
        if (!existing.email_verified_at) {
          await tx.query(`UPDATE users SET password_hash = NULL, email_verified_at = now() WHERE id = $1`, [existing.id])
          await revokeAllSessions(tx, existing.id)
        }
      } else {
        const id = newId('usr')
        await tx.query(`INSERT INTO users (id, email, display_name, email_verified_at) VALUES ($1,$2,$3,now())`, [id, profile.email, profile.name.slice(0, 80) || profile.email])
        const ws = await createWorkspaceTx(tx, id, { name: `${(profile.name || 'My').split(/\s+/)[0]}'s workspace` }, { ip: meta.ip })
        await tx.query(`UPDATE users SET last_org_id = $2 WHERE id = $1`, [id, ws.id])
        user = await tx.one(`SELECT * FROM users WHERE id = $1`, [id])
        isNew = true
        await append(tx, { actorUserId: id, action: 'account.created', ip: meta.ip })
      }
      await tx.query(`INSERT INTO oauth_accounts (id, user_id, provider, provider_account_id, email) VALUES ($1,$2,$3,$4,$5)`, [newId('oau'), user.id, profile.provider, profile.sub, profile.email])
      await append(tx, { actorUserId: user.id, action: 'oauth.linked', targetType: 'oauth', targetId: profile.provider })
    }
    if (user.status === 'deactivated') {
      await tx.query(`UPDATE users SET status = 'active', deactivated_at = NULL WHERE id = $1`, [user.id])
      await reactivateOwnedWorkspaces(tx, user.id)
    }
    const mfa = !!user.totp_enabled_at || user.email_otp_enabled
    const session = await createSession(tx, user.id, meta, { mfaPending: mfa })
    await append(tx, { actorUserId: user.id, action: mfa ? 'auth.password_ok_mfa_pending' : 'auth.login', ip: meta.ip, requestId: meta.requestId })
    return { sessionToken: session.token, userId: user.id, isNew }
  })
}

export async function listConnectedAccounts(userId: string) {
  const rows = await withGlobalTx((tx) => tx.rows(`SELECT provider, email, created_at FROM oauth_accounts WHERE user_id = $1 ORDER BY created_at`, [userId]), { readOnly: true })
  return rows.map((r) => ({ provider: r.provider as OAuthProvider, email: r.email as string | null, linkedAt: r.created_at as Date }))
}

export async function unlinkAccount(userId: string, provider: OAuthProvider) {
  await withGlobalTx(async (tx) => {
    const u = await tx.one<any>(`SELECT password_hash, (SELECT count(*) FROM oauth_accounts WHERE user_id = $1)::int AS n FROM users WHERE id = $1`, [userId])
    if (!u?.password_hash && u?.n <= 1) throw new DomainError('CONFLICT', 'Set a password before disconnecting your only sign-in method.')
    await tx.query(`DELETE FROM oauth_accounts WHERE user_id = $1 AND provider = $2`, [userId, provider])
    await append(tx, { actorUserId: userId, action: 'oauth.unlinked', targetType: 'oauth', targetId: provider })
  })
}

void mapUser
