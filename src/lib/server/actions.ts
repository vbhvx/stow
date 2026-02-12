import 'server-only'
import { isDomainError } from '@/lib/errors'

/** What every server action returns to <ActionForm>. Redirects are thrown by Next and re-thrown here. */
export type ActionState = {
  ok: boolean
  message?: string
  error?: string
  /** Field the error belongs to (matches the input's `name`). */
  field?: string
  code?: string
  data?: Record<string, unknown>
} | null

const isNextControl = (e: unknown) => {
  const d = (e as { digest?: unknown } | null)?.digest
  return typeof d === 'string' && (d.startsWith('NEXT_REDIRECT') || d.startsWith('NEXT_HTTP_ERROR_FALLBACK') || d === 'NEXT_NOT_FOUND')
}

/** Wrap an action body: domain errors become field/form errors, Next control-flow errors pass through, the rest are masked. */
export async function run(fn: () => Promise<ActionState | void>): Promise<ActionState> {
  try {
    return (await fn()) ?? { ok: true }
  } catch (e) {
    if (isNextControl(e)) throw e
    if (isDomainError(e)) return { ok: false, error: e.message, field: typeof e.extra.field === 'string' ? e.extra.field : undefined, code: e.code, data: e.extra }
    console.error('[action] unexpected error', e)
    return { ok: false, error: 'Something went wrong on our side. Try again in a moment.' }
  }
}

export const raw = (fd: FormData, k: string) => String(fd.get(k) ?? '')
