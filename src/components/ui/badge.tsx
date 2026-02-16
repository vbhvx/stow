import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

type Tone = 'neutral' | 'accent' | 'warn' | 'deny' | 'ok'
const tones: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-ink-2 border-line',
  accent: 'bg-accent-soft text-accent border-transparent',
  warn: 'bg-warn-soft text-warn border-transparent',
  deny: 'bg-deny-soft text-deny border-transparent',
  ok: 'bg-ok-soft text-ok border-transparent',
}

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium', tones[tone], className)}>{children}</span>
}

const ROLE_TONE: Record<string, Tone> = { owner: 'accent', admin: 'accent', member: 'neutral', viewer: 'neutral' }
export const RoleBadge = ({ role }: { role: string }) => <Badge tone={ROLE_TONE[role] ?? 'neutral'} className="capitalize">{role}</Badge>

const STATUS: Record<string, [Tone, string]> = {
  available: ['ok', 'Available'], pending: ['warn', 'Pending'], verifying: ['warn', 'Verifying'], rejected: ['deny', 'Rejected'], missing: ['deny', 'Missing'],
  soft_deleted: ['neutral', 'Deleted'], purged: ['neutral', 'Purged'],
  active: ['ok', 'Active'], suspended: ['warn', 'Suspended'], revoked: ['neutral', 'Revoked'], expired: ['neutral', 'Expired'], exhausted: ['neutral', 'Limit reached'], object_gone: ['neutral', 'File gone'],
  accepted: ['ok', 'Accepted'], open: ['ok', 'Open'], closed: ['neutral', 'Closed'], paid: ['ok', 'Paid'], void: ['neutral', 'Void'],
  delivered: ['ok', 'Delivered'], failed: ['deny', 'Failed'], done: ['ok', 'Done'], running: ['warn', 'Running'],
}
export function StatusBadge({ status }: { status: string }) {
  const [tone, label] = STATUS[status] ?? ['neutral', status]
  return <Badge tone={tone}>{label}</Badge>
}
