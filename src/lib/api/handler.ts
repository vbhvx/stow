import { NextResponse, type NextRequest } from 'next/server'
import { randomUUID } from 'node:crypto'
import type { ZodType } from 'zod'
import { env } from '@/lib/env'
import { DomainError, isDomainError, toProblem } from '@/lib/errors'
import { rateLimit } from '@/lib/rate-limit'
import { log } from '@/lib/log'
import { authenticateKey } from '@/modules/apikeys'
import { getSessionUser } from '@/modules/identity'
import { loadUserCtx, listWorkspaces } from '@/modules/workspaces'
import type { Ctx } from '@/modules/workspaces/rbac'
import { assertApiCallsAvailable, recordApiCall } from '@/modules/usage'

const SESSION_NAMES = ['__Host-stow_session', 'stow_session']

export interface ApiCtx { ctx: Ctx; req: NextRequest; requestId: string; params: Record<string, string>; userId: string | null }

export const json = (data: unknown, init: ResponseInit & { requestId?: string } = {}) =>
  NextResponse.json(data, { ...init, headers: { 'x-request-id': init.requestId ?? '', ...(init.headers ?? {}) } })

export const clientIp = (req: NextRequest) => req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || undefined

/** Cookie-authenticated mutations must come from our own origin (CSRF defence in depth on top of SameSite=Lax). */
function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get('origin')
  if (!origin) return req.headers.get('sec-fetch-site') !== 'cross-site'
  try {
    const o = new URL(origin)
    return o.host === req.headers.get('host') || o.host === new URL(env().APP_URL).host
  } catch { return false }
}

async function resolveCtx(req: NextRequest, requestId: string): Promise<{ ctx: Ctx; userId: string | null; via: 'key' | 'session' } | null> {
  const meta = { ip: clientIp(req), requestId }
  const auth = req.headers.get('authorization')
  if (auth) {
    const m = /^Bearer\s+(.+)$/i.exec(auth)
    if (!m) return null
    const ctx = await authenticateKey(m[1]!, meta)
    return ctx ? { ctx, userId: null, via: 'key' } : null
  }
  const token = SESSION_NAMES.map((n) => req.cookies.get(n)?.value).find(Boolean)
  const s = await getSessionUser(token)
  if (!s || s.session.mfaPending) return null
  const all = await listWorkspaces(s.user.id)
  const wanted = req.headers.get('stow-workspace') ?? req.cookies.get('stow_ws')?.value
  const pick = all.find((w) => w.id === wanted) ?? all.find((w) => w.id === s.user.lastWorkspaceId) ?? all[0]
  if (!pick) return null
  if (wanted && wanted !== pick.id && req.headers.get('stow-workspace')) throw new DomainError('NOT_FOUND', 'Workspace not found.')
  const ctx = await loadUserCtx(s.user.id, pick.id, meta)
  return ctx ? { ctx, userId: s.user.id, via: 'session' } : null
}

export interface RouteOptions<B> {
  /** Route class for rate limiting. */
  limit?: 'read' | 'write' | 'upload'
  body?: ZodType<B>
  /** Skip the quota gate and call metering, for example health probes. */
  public?: boolean
}

type Handler<B> = (a: ApiCtx & { body: B }) => Promise<Response | unknown>

const LIMITS = { read: [600, 60], write: [300, 60], upload: [300, 60] } as const

/**
 * One wrapper for every API route: request id, credentials (Bearer key or session cookie), same-origin check for cookies,
 * rate limiting, call metering, body validation and problem+json errors. Handlers contain no HTTP concerns.
 */
export function api<B = undefined>(opts: RouteOptions<B>, handler: Handler<B>) {
  return async (req: NextRequest, route: { params: Promise<Record<string, string>> }): Promise<Response> => {
    const requestId = req.headers.get('x-request-id') ?? `req_${randomUUID().replaceAll('-', '').slice(0, 20)}`
    const started = Date.now()
    const headers: Record<string, string> = { 'x-request-id': requestId, 'cache-control': 'no-store' }
    try {
      const params = await route.params
      const r = await resolveCtx(req, requestId)
      if (!r) throw new DomainError('UNAUTHENTICATED', 'Send a valid API key as Authorization: Bearer stw_live_… or log in.')
      const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
      if (r.via === 'session' && mutating && !sameOrigin(req)) throw new DomainError('FORBIDDEN', 'Cross-origin requests are not allowed with a session cookie.')
      const cls = opts.limit ?? (mutating ? 'write' : 'read')
      const [max, win] = LIMITS[cls]
      const rl = await rateLimit(`api:${cls}`, r.via === 'key' ? (r.ctx.principal as { keyId: string }).keyId : r.userId!, max, win)
      headers['ratelimit-limit'] = String(rl.limit)
      headers['ratelimit-remaining'] = String(rl.remaining)
      if (!rl.allowed) { headers['retry-after'] = String(rl.resetSeconds); throw new DomainError('RATE_LIMITED', 'Too many requests.', { retryAfter: rl.resetSeconds }) }
      if (!opts.public) {
        if (r.via === 'key') await assertApiCallsAvailable(r.ctx.workspaceId, r.ctx.plan, r.ctx.limitsOverride)
        await recordApiCall(r.ctx.workspaceId)
      }
      let body = undefined as B
      if (opts.body) {
        let raw: unknown
        try { raw = await req.json() } catch { throw new DomainError('VALIDATION', 'Send a JSON body.') }
        const parsed = opts.body.safeParse(raw)
        if (!parsed.success) {
          const i = parsed.error.issues[0]!
          throw new DomainError('VALIDATION', `${i.path.join('.') || 'body'}: ${i.message}`, { field: String(i.path[0] ?? ''), issues: parsed.error.issues.map((x) => ({ path: x.path.join('.'), message: x.message })) })
        }
        body = parsed.data
      }
      const out = await handler({ ctx: r.ctx, req, requestId, params, body, userId: r.userId })
      if (out instanceof Response) { for (const [k, v] of Object.entries(headers)) if (!out.headers.has(k)) out.headers.set(k, v); return out }
      return NextResponse.json(out ?? null, { status: req.method === 'POST' ? 201 : 200, headers })
    } catch (e) {
      const { status, body } = toProblem(e, requestId)
      if (status >= 500) log('error', 'api error', { requestId, route: req.nextUrl.pathname, error: e instanceof Error ? e.message : String(e) })
      if (isDomainError(e) && e.code === 'RATE_LIMITED') headers['retry-after'] = String(e.extra.retryAfter ?? 1)
      return NextResponse.json(body, { status, headers: { ...headers, 'content-type': 'application/problem+json' } })
    } finally {
      log('debug', 'api', { requestId, method: req.method, path: req.nextUrl.pathname, ms: Date.now() - started })
    }
  }
}

/** Unauthenticated routes (link redemption, health): same error mapping, no credentials. */
export function open(handler: (a: { req: NextRequest; requestId: string; params: Record<string, any> }) => Promise<Response>) {
  return async (req: NextRequest, route: { params: Promise<Record<string, any>> }): Promise<Response> => {
    const requestId = req.headers.get('x-request-id') ?? `req_${randomUUID().replaceAll('-', '').slice(0, 20)}`
    try { return await handler({ req, requestId, params: await route.params }) } catch (e) {
      const { status, body } = toProblem(e, requestId)
      return NextResponse.json(body, { status, headers: { 'x-request-id': requestId, 'content-type': 'application/problem+json', 'cache-control': 'no-store' } })
    }
  }
}
