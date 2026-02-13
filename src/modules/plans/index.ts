const GB = 1024 ** 3
const MB = 1024 ** 2

export type PlanKey = 'free' | 'pro' | 'team'

export interface Limits {
  storageBytes: number
  objects: number
  egressBytes: number
  apiCalls: number
  maxObjectBytes: number
  buckets: number
  members: number
  webhooks: number
}

export interface Plan {
  key: PlanKey
  name: string
  priceCents: number
  blurb: string
  limits: Limits
}

/** Free plus two paid tiers. Tiers differ by usage limits only; every feature is on every plan. */
export const PLANS: Record<PlanKey, Plan> = {
  free: {
    key: 'free', name: 'Free', priceCents: 0, blurb: 'For trying Stow and small side projects.',
    limits: { storageBytes: 1 * GB, objects: 1_000, egressBytes: 5 * GB, apiCalls: 10_000, maxObjectBytes: 25 * MB, buckets: 3, members: 2, webhooks: 1 },
  },
  pro: {
    key: 'pro', name: 'Pro', priceCents: 1200, blurb: 'For products with real users uploading real files.',
    limits: { storageBytes: 50 * GB, objects: 100_000, egressBytes: 200 * GB, apiCalls: 500_000, maxObjectBytes: 100 * MB, buckets: 20, members: 10, webhooks: 5 },
  },
  team: {
    key: 'team', name: 'Team', priceCents: 4900, blurb: 'For teams that share buckets and need headroom.',
    limits: { storageBytes: 1024 * GB, objects: 5_000_000, egressBytes: 2048 * GB, apiCalls: 5_000_000, maxObjectBytes: 500 * MB, buckets: 200, members: 50, webhooks: 20 },
  },
}

export const PLAN_ORDER: PlanKey[] = ['free', 'pro', 'team']
export const isPlanKey = (v: unknown): v is PlanKey => v === 'free' || v === 'pro' || v === 'team'
export const planRank = (k: PlanKey) => PLAN_ORDER.indexOf(k)

export function limitsFor(plan: PlanKey, override?: Partial<Limits> | null): Limits {
  return { ...PLANS[plan].limits, ...(override ?? {}) }
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++ }
  return `${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)} ${units[i]}`
}

export const LIMIT_LABELS: Record<keyof Limits, string> = {
  storageBytes: 'Storage', objects: 'Objects', egressBytes: 'Egress per month', apiCalls: 'API calls per month',
  maxObjectBytes: 'Largest object', buckets: 'Buckets', members: 'Members', webhooks: 'Webhook endpoints',
}
