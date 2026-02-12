import { z } from 'zod'

const optional = z.string().optional().transform((v) => (v && v.length > 0 ? v : undefined))

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_URL: z.string().url().default('http://localhost:3000'),
  DATABASE_URL: z.string().min(1),
  SESSION_PEPPER: z.string().min(32, 'SESSION_PEPPER must be at least 32 characters'),
  ENCRYPTION_KEY: z.string().min(32, 'ENCRYPTION_KEY must be at least 32 characters'),
  RESEND_API_KEY: optional,
  EMAIL_FROM: z.string().default('Stow <no-reply@stow.example>'),
  /** Directory of the local disk object store (the default storage provider). */
  STORAGE_ROOT: z.string().default('./.data/objects'),
  STORAGE_PROVIDER: z.enum(['local-disk']).default('local-disk'),
  /** Allow webhook endpoints on http:// and private addresses (development and tests only). */
  WEBHOOK_ALLOW_PRIVATE: optional,
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  GITHUB_CLIENT_ID: optional,
  GITHUB_CLIENT_SECRET: optional,
  /** Bearer secret for /api/internal/jobs (cron). Unset => the endpoint answers 503. */
  CRON_SECRET: optional,
  /** Signing secret for inbound Resend (Svix-style) webhooks. Unset => the endpoint answers 503. */
  RESEND_WEBHOOK_SECRET: optional,
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
})

export type Env = z.infer<typeof schema>

let cached: Env | undefined

/** Validated at first use so a bad deploy fails loudly with the missing key names. */
export function env(): Env {
  if (cached) return cached
  const parsed = schema.safeParse(process.env)
  if (!parsed.success) {
    const keys = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
    throw new Error(`Invalid environment: ${keys}`)
  }
  cached = parsed.data
  return cached
}

export const isProd = () => env().NODE_ENV === 'production'
