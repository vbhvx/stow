import type { Metadata } from 'next'
import Link from 'next/link'
import { LinkButton } from '@/components/ui/button'
import { EndCta } from '@/components/marketing/end-cta'
import { LIMIT_LABELS, PLANS, PLAN_ORDER, formatBytes, type Limits } from '@/modules/plans'
import { formatMoney, formatNumber } from '@/lib/utils'

export const metadata: Metadata = { title: 'Pricing', description: 'Free, Pro and Team plans with storage, object count, egress and API call quotas. Billing is simulated.' }

const ROWS: (keyof Limits)[] = ['storageBytes', 'objects', 'egressBytes', 'apiCalls', 'maxObjectBytes', 'buckets', 'members', 'webhooks']
const show = (k: keyof Limits, v: number) => (k === 'storageBytes' || k === 'egressBytes' || k === 'maxObjectBytes' ? formatBytes(v) : formatNumber(v))

export default function Pricing() {
  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pb-6 pt-14 sm:px-6 sm:pt-20">
        <h1 className="max-w-3xl text-balance text-5xl font-semibold leading-[1.05] tracking-tight text-ink">Every plan has every feature. Quotas are the difference.</h1>
        <p className="mt-5 max-w-xl text-lg text-ink-2">Start free. When a meter fills up you get a warning at 80% and again at 100%, and you can upgrade in a click.</p>
      </div>
      <section aria-label="Plans" className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="grid gap-5 lg:grid-cols-3">
          {PLAN_ORDER.map((k) => {
            const p = PLANS[k]
            return (
              <div key={k} className={`flex flex-col rounded-xl border p-6 ${k === 'pro' ? 'border-accent ring-1 ring-accent' : 'border-line'}`}>
                <h2 className="text-xl font-semibold text-ink">{p.name}</h2>
                <p className="mt-1 text-sm text-ink-2">{p.blurb}</p>
                <p className="mt-4 text-4xl font-semibold tracking-tight text-ink">{formatMoney(p.priceCents)}<span className="text-base font-normal text-ink-2"> a month</span></p>
                <dl className="tnum mt-5 grid flex-1 gap-2 text-sm">{ROWS.map((r) => <div key={r} className="flex justify-between gap-3 border-t border-line pt-2"><dt className="text-ink-2">{LIMIT_LABELS[r]}</dt><dd className="font-medium text-ink">{show(r, p.limits[r])}</dd></div>)}</dl>
                <div className="mt-6"><LinkButton href={`/signup?plan=${k}`} variant={k === 'pro' ? 'primary' : 'secondary'} className="w-full">{k === 'free' ? 'Start free' : `Choose ${p.name}`}</LinkButton></div>
              </div>
            )
          })}
        </div>
        <ul className="mt-10 grid max-w-3xl gap-2 text-sm text-ink-2">
          <li>Billing is simulated. Choosing a paid plan records an invoice; no money moves and no card number is stored beyond its last four digits.</li>
          <li>Egress and API calls reset on the first of each month. Storage and object count are live totals.</li>
          <li>Downgrades take effect at the end of the period, and only if your usage fits the smaller plan.</li>
        </ul>
        <p className="mt-6 text-sm text-ink-2">Questions? <Link href="/contact" className="font-medium text-accent underline underline-offset-2">Contact us</Link> or read <Link href="/docs/errors-and-limits" className="font-medium text-accent underline underline-offset-2">how quotas behave</Link>.</p>
      </section>
      <EndCta />
    </>
  )
}
