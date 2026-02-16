import { cn, formatNumber } from '@/lib/utils'

export type MeterState = 'ok' | 'warning' | 'full' | 'over'

const STATE_TEXT: Record<MeterState, string> = { ok: '', warning: 'Nearing limit', full: 'Limit reached', over: 'Over limit' }

/**
 * Value, soft/hard kind and limit. State is spelled out in text and drawn with a hatch pattern,
 * so it never depends on colour alone.
 */
export function UsageMeter({ label, used, limit, state, note, compact, format = formatNumber }: { label: string; used: number; limit: number; state: MeterState; note?: string; compact?: boolean; format?: (n: number) => string }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-ink">{label}</span>
        <span className="tnum text-sm text-ink-2">
          <span className="font-semibold text-ink">{format(used)}</span> of {format(limit)}
        </span>
      </div>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used} aria-valuetext={`${format(used)} of ${format(limit)}${STATE_TEXT[state] ? `, ${STATE_TEXT[state]}` : ''}`}
        className={cn('relative overflow-hidden rounded-full bg-surface-2 ring-1 ring-inset ring-line', compact ? 'h-1.5' : 'h-2.5')}>
        <div className={cn('h-full rounded-full transition-[width] duration-500', `meter-fill-${state}`)} style={{ width: `${pct}%` }} />
      </div>
      {!compact && (
        <p className="flex justify-between text-xs text-muted">
          <span className={cn(state !== 'ok' && 'font-semibold', state === 'warning' && 'text-warn', (state === 'full' || state === 'over') && 'text-deny')}>{STATE_TEXT[state] || `${pct}% used`}</span>
          {note && <span>{note}</span>}
        </p>
      )}
    </div>
  )
}
