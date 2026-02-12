export type ErrorCode =
  | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'VALIDATION' | 'CONFLICT' | 'RATE_LIMITED'
  | 'QUOTA_EXCEEDED' | 'LAST_OWNER' | 'TOKEN_INVALID' | 'TOKEN_EXPIRED' | 'TOKEN_USED' | 'ACCOUNT_LOCKED'
  | 'REAUTH_REQUIRED' | 'PRECONDITION_FAILED' | 'INVALID_TRANSITION' | 'EMAIL_NOT_VERIFIED' | 'OTP_REQUIRED'
  | 'ACCOUNT_DEACTIVATED' | 'PASSWORD_REQUIRED' | 'MIME_NOT_ALLOWED' | 'TOO_LARGE' | 'OBJECT_NOT_AVAILABLE'
  | 'CHECKSUM_MISMATCH' | 'LINK_EXPIRED' | 'LINK_REVOKED' | 'INVALID_SIGNATURE' | 'WORKSPACE_SUSPENDED'
  | 'BUCKET_NOT_EMPTY' | 'PLAN_LIMIT' | 'SIZE_MISMATCH' | 'INTERNAL'

const STATUS: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, VALIDATION: 422, CONFLICT: 409, RATE_LIMITED: 429,
  QUOTA_EXCEEDED: 402, LAST_OWNER: 409, TOKEN_INVALID: 400, TOKEN_EXPIRED: 410, TOKEN_USED: 409, ACCOUNT_LOCKED: 423,
  REAUTH_REQUIRED: 403, PRECONDITION_FAILED: 412, INVALID_TRANSITION: 409, EMAIL_NOT_VERIFIED: 403, OTP_REQUIRED: 401,
  ACCOUNT_DEACTIVATED: 403, PASSWORD_REQUIRED: 403, MIME_NOT_ALLOWED: 415, TOO_LARGE: 413, OBJECT_NOT_AVAILABLE: 409,
  CHECKSUM_MISMATCH: 422, LINK_EXPIRED: 410, LINK_REVOKED: 410, INVALID_SIGNATURE: 403, WORKSPACE_SUSPENDED: 403,
  BUCKET_NOT_EMPTY: 409, PLAN_LIMIT: 402, SIZE_MISMATCH: 422, INTERNAL: 500,
}

export class DomainError extends Error {
  readonly status: number
  constructor(readonly code: ErrorCode, message: string, readonly extra: Record<string, unknown> = {}) {
    super(message)
    this.name = 'DomainError'
    this.status = STATUS[code]
  }
}

export const isDomainError = (e: unknown): e is DomainError => e instanceof DomainError

/** RFC 9457 problem+json body. Unexpected errors expose only the request id. */
export function toProblem(e: unknown, requestId: string) {
  if (isDomainError(e)) {
    return {
      status: e.status,
      body: { type: `https://stow.example/errors/${e.code.toLowerCase()}`, title: e.message, status: e.status, detail: e.message, code: e.code.toLowerCase(), request_id: requestId, ...e.extra },
    }
  }
  return { status: 500, body: { type: 'https://stow.example/errors/internal', title: 'Internal error', status: 500, code: 'internal', request_id: requestId } }
}
