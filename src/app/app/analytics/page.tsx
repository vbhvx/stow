import type { Metadata } from 'next'
import Link from 'next/link'
import { PageHeader, SectionTitle, Surface } from '@/components/ui/surface'
import { UsageMeter } from '@/components/ui/meter'
import { requireWorkspace } from '@/lib/server/session'
import { cn, formatNumber } from '@/lib/utils'
import { getUsage, meters, usageSeries } from '@/modules/usage'
import { formatBytes } from '@/modules/plans'

export const metadata: Metadata = { title: 'Analytics' }

const RANGES = [7, 14, 30, 90] as const

function Chart({ title, unit, points, kind, format }: { title: string; unit: string; points: { day: string; v: number }[]; kind: 'bars' | 'line'; format: (n: number) => string }) {
  const W = 640, H = 180, PL = 8, PR = 8, PT = 12, PB = 24
  const max = Math.max(...points.map((p) => p.v), 1)
  const n = points.length
  const x = (i: number) => PL + (n === 1 ? (W - PL - PR) / 2 : (i * (W - PL - PR)) / (n - 1))
  const y = (v: number) => PT + (H - PT - PB) * (1 - v / max)
  const bw = Math.max(2, ((W - PL - PR) / n) * 0.7)
  const total = points.reduce((a, p) => a + p.v, 0)
  const last = points[points.length - 1]?.v ?? 0
  const peak = points.reduce((a, p) => (p.v > a.v ? p : a), points[0] ?? { day: '', v: 0 })
  const summary = kind === 'line' ? `Now ${format(last)}. Highest ${format(peak.v)} on ${peak.day}.` : `Total ${format(total)} over ${n} days. Busiest day ${peak.day} with ${format(peak.v)}.`
  return (
    <Surface className="p-5">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <p className="mt-0.5 text-sm text-ink-2">{summary}</p>
      <svg role="img" aria-label={`${title}. ${summary}`} viewBox={`0 0 ${W} ${H}`} className="mt-3 h-auto w-full text-accent">
        {[0, 0.5, 1].map((t) => <line key={t} x1={PL} x2={W - PR} y1={y(max * t)} y2={y(max * t)} stroke="var(--line)" strokeWidth="1" />)}
        {kind === 'bars'
          ? points.map((p, i) => <rect key={p.day} x={x(i) - bw / 2} y={y(p.v)} width={bw} height={Math.max(H - PB - y(p.v), p.v > 0 ? 1.5 : 0)} rx="1.5" fill="currentColor" />)
          : <><polyline fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinejoin="round" points={points.map((p, i) => `${x(i)},${y(p.v)}`).join(' ')} />{points.length < 40 && points.map((p, i) => <circle key={p.day} cx={x(i)} cy={y(p.v)} r="2.5" fill="var(--surface)" stroke="currentColor" strokeWidth="1.75" />)}</>}
        <text x={PL} y={H - 6} fontSize="11" fill="var(--muted)">{points[0]?.day.slice(5)}</text>
        <text x={W - PR} y={H - 6} fontSize="11" fill="var(--muted)" textAnchor="end">{points[n - 1]?.day.slice(5)}</text>
        <text x={W - PR} y={PT - 2} fontSize="11" fill="var(--muted)" textAnchor="end">{format(max)} {unit}</text>
      </svg>
      <details className="mt-2 text-[13px] text-ink-2">
        <summary className="cursor-pointer underline-offset-2 hover:underline">Show the numbers</summary>
        <div className="mt-2 max-h-48 overflow-y-auto"><table className="w-full text-left"><thead><tr><th className="py-1 font-medium">Day</th><th className="py-1 text-right font-medium">{title}</th></tr></thead><tbody>{points.slice().reverse().map((p) => <tr key={p.day} className="border-t border-line"><td className="py-1">{p.day}</td><td className="tnum py-1 text-right">{format(p.v)}</td></tr>)}</tbody></table></div>
      </details>
    </Surface>
  )
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const sp = await searchParams
  const days = (RANGES.find((d) => String(d) === sp.days) ?? 30) as 7 | 14 | 30 | 90
  const { ctx } = await requireWorkspace('/app/analytics', 'analytics.read')
  const [series, usage] = await Promise.all([usageSeries(ctx.workspaceId, days), getUsage(ctx.workspaceId, ctx.plan, ctx.limitsOverride)])
  return (
    <>
      <PageHeader title="Analytics" description="Storage, egress and API calls over time, and where this month stands against your plan."
        actions={<nav aria-label="Range" className="flex gap-1 rounded-lg border border-line-strong p-1">{RANGES.map((d) => <Link key={d} href={`/app/analytics?days=${d}`} aria-current={d === days ? 'page' : undefined} className={cn('rounded-md px-3 py-1.5 text-sm', d === days ? 'bg-accent text-accent-ink' : 'text-ink-2 hover:bg-surface-2')}>{d} days</Link>)}</nav>} />
      <section className="mb-10">
        <SectionTitle title="Quota use this month" />
        <Surface className="grid gap-6 p-5 sm:grid-cols-2">{meters(usage).map((m) => <UsageMeter key={m.metric} label={m.label} used={m.used} limit={m.limit} state={m.state} format={m.unit === 'bytes' ? formatBytes : formatNumber} />)}</Surface>
      </section>
      <div className="grid gap-5 lg:grid-cols-2">
        <Chart title="Stored bytes" unit="" kind="line" format={formatBytes} points={series.map((p) => ({ day: p.day, v: p.storedBytes }))} />
        <Chart title="Objects" unit="" kind="line" format={formatNumber} points={series.map((p) => ({ day: p.day, v: p.objectCount }))} />
        <Chart title="Egress" unit="" kind="bars" format={formatBytes} points={series.map((p) => ({ day: p.day, v: p.egressBytes }))} />
        <Chart title="API calls" unit="" kind="bars" format={formatNumber} points={series.map((p) => ({ day: p.day, v: p.apiCalls }))} />
      </div>
      <p className="mt-6 text-[13px] text-muted">Days are UTC. Egress counts bytes streamed to readers and signed links; API calls count requests to the REST API with a key or a session.</p>
    </>
  )
}
