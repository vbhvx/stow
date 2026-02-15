import type { Metadata } from 'next'
import Link from 'next/link'
import { LinkButton } from '@/components/ui/button'
import { EndCta } from '@/components/marketing/end-cta'
import { ObjectRows, Window, Chip } from '@/components/marketing/panels'
import { PLANS, PLAN_ORDER, formatBytes } from '@/modules/plans'
import { formatMoney, formatNumber } from '@/lib/utils'

export const metadata: Metadata = { title: 'Stow: private file storage with signed links and lifecycle rules', description: 'Buckets, private-by-default objects, expiring signed links and lifecycle rules that clean up for you. A storage service your apps call.' }

const Section = ({ id, children, className }: { id: string; children: React.ReactNode; className?: string }) => <section aria-labelledby={id} className={className}><div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28">{children}</div></section>

export default function Landing() {
  return (
    <>
      <section aria-labelledby="hero-h" className="border-b border-line">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 pb-16 pt-14 sm:px-6 sm:pt-20 lg:grid-cols-[1fr_1.15fr] lg:items-center lg:gap-16">
          <div className="rise">
            <h1 id="hero-h" className="text-balance text-5xl font-semibold leading-[1.04] tracking-tight text-ink sm:text-6xl">Put files somewhere safe. Hand out links that expire.</h1>
            <p className="mt-6 max-w-lg text-lg text-ink-2">Stow stores your uploads in private buckets, checks every file before anyone can read it, and deletes old ones on a schedule you set.</p>
            <div className="mt-8 flex flex-wrap gap-3"><LinkButton href="/signup" size="lg">Sign up free</LinkButton><LinkButton href="/login" size="lg" variant="secondary">Log in</LinkButton></div>
            <p className="mt-4 text-sm text-muted">Free plan: {formatBytes(PLANS.free.limits.storageBytes)} of storage, no card.</p>
          </div>
          <Window title="my-first-bucket / reports/" className="rise [animation-delay:120ms]">
            <ObjectRows rows={[{ name: 'q1-summary.pdf', state: 'available', size: '2.4 MB', when: '2 min ago' }, { name: 'q2-draft.pdf', state: 'verifying', size: '3.1 MB', when: 'just now' }, { name: 'export.csv', state: 'rejected', size: '48 KB', when: '1 hour ago' }]} />
            <div className="border-t border-line bg-surface-2/50 px-4 py-3 text-sm text-ink-2"><span className="font-medium text-ink">export.csv</span> was rejected: the bytes do not match the declared type.</div>
          </Window>
        </div>
      </section>

      <Section id="private-h">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr] lg:items-center">
          <div>
            <h2 id="private-h" className="text-balance text-4xl font-semibold tracking-tight text-ink">Nothing is public until you say so.</h2>
            <p className="mt-5 max-w-md text-lg text-ink-2">A new bucket is private. A file cannot be read until it is available, and a file in another workspace does not exist as far as you can tell.</p>
            <ul className="mt-6 grid gap-2 text-ink-2"><li>Owner, admin, member and viewer roles.</li><li>Keys limited to a permission and to chosen buckets.</li><li>Public read is an explicit, per-bucket choice.</li></ul>
          </div>
          <Window title="Settings / API keys">
            <ul className="divide-y divide-line text-sm">
              {[['Production uploader', 'write', 'user-uploads'], ['Reporting job', 'read', 'all buckets'], ['Backup agent', 'write', 'backups']].map(([n, p, b]) => <li key={n} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"><span><span className="font-medium text-ink">{n}</span><span className="block font-mono text-xs text-muted">stw_live_a8f3k2d9_…</span></span><span className="text-ink-2"><span className="capitalize">{p}</span> on {b}</span></li>)}
            </ul>
          </Window>
        </div>
      </Section>

      <Section id="checks-h" className="border-y border-line bg-surface-2/50">
        <div className="grid gap-12 lg:grid-cols-2 lg:items-center">
          <Window title="Upload manager" className="order-2 lg:order-1">
            <ol className="divide-y divide-line text-sm">
              {[['logo.png', '100%', 'Available'], ['site-export.zip', '64%', 'Uploading'], ['scan-0412.pdf', '', 'Verifying']].map(([n, p, s]) => <li key={n} className="grid gap-1.5 px-4 py-3"><div className="flex justify-between"><span className="font-medium text-ink">{n}</span><span className="text-ink-2">{s}</span></div>{p && <div className="h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent" style={{ width: p }} /></div>}</li>)}
            </ol>
          </Window>
          <div className="order-1 lg:order-2">
            <h2 id="checks-h" className="text-balance text-4xl font-semibold tracking-tight text-ink">Every upload is checked before it counts.</h2>
            <p className="mt-5 max-w-md text-lg text-ink-2">Stow compares the size, the SHA-256 and the first bytes of the file with what you declared. A .png that is not a PNG is rejected, and its name is free again.</p>
          </div>
        </div>
      </Section>

      <Section id="links-h">
        <div className="grid gap-12 lg:grid-cols-[1.1fr_1fr] lg:items-center">
          <div>
            <h2 id="links-h" className="text-balance text-4xl font-semibold tracking-tight text-ink">Share a file for ten seconds or seven days.</h2>
            <p className="mt-5 max-w-md text-lg text-ink-2">The person opening a signed link needs no account. Set a download limit, restrict it to an address range, and revoke it whenever you like. It stops working the moment the file is deleted.</p>
            <p className="mt-4 text-sm text-ink-2">Every opening is in the audit log, with the address it came from.</p>
          </div>
          <Window title="Links / q1-summary.pdf">
            <dl className="grid gap-3 p-4 text-sm sm:grid-cols-2">
              <div><dt className="text-[13px] text-muted">Lasts</dt><dd className="font-medium text-ink">1 hour</dd></div><div><dt className="text-[13px] text-muted">Downloads</dt><dd className="font-medium text-ink">1 of 3 used</dd></div>
              <div className="sm:col-span-2"><dt className="text-[13px] text-muted">Address</dt><dd className="break-all font-mono text-xs text-ink">/s/lnk_01K2…Q7.k_x9f2ab.1893456000.mZ3…</dd></div>
            </dl>
            <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm"><span className="text-ink-2">Opened from 203.0.113.7, 4 minutes ago</span><span className="rounded-lg border border-line-strong px-3 py-1 text-[13px] font-medium">Revoke</span></div>
          </Window>
        </div>
      </Section>

      <section aria-labelledby="life-h" className="bg-ink text-bg">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-24 sm:px-6 sm:py-32 lg:grid-cols-[1fr_1fr] lg:items-center">
          <div>
            <h2 id="life-h" className="text-balance text-5xl font-semibold leading-[1.05] tracking-tight">Let old files delete themselves.</h2>
            <p className="mt-6 max-w-md text-lg opacity-80">Write a rule: everything under tmp/ older than a day. Run a dry run first and Stow says how many files and bytes it would touch. Deleted files stay recoverable for seven days.</p>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/5 p-5 text-sm">
            <p className="font-mono text-xs opacity-70">Expire tmp/ after 24 hours</p>
            <p className="mt-3 text-2xl font-semibold tnum">142 objects, 1.2 GB</p>
            <p className="mt-1 opacity-80">would be affected. Nothing has been changed.</p>
            <div className="mt-5 flex gap-2"><span className="rounded-lg bg-bg px-3 py-1.5 text-[13px] font-medium text-ink">Turn on</span><span className="rounded-lg border border-white/25 px-3 py-1.5 text-[13px]">Not yet</span></div>
          </div>
        </div>
      </section>

      <Section id="api-h">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr] lg:items-center">
          <div>
            <h2 id="api-h" className="text-balance text-4xl font-semibold tracking-tight text-ink">A small API and signed webhooks.</h2>
            <p className="mt-5 max-w-md text-lg text-ink-2">Start an upload, send bytes, complete it. Subscribe to <code className="font-mono text-base">object.created</code>, <code className="font-mono text-base">object.expired</code> and quota events, each signed with HMAC-SHA256.</p>
            <p className="mt-4 text-sm"><Link href="/docs/api" className="font-medium text-accent underline underline-offset-2">Read the API reference</Link></p>
          </div>
          <pre tabIndex={0} aria-label="Example request" className="overflow-x-auto rounded-xl bg-ink p-5 font-mono text-[13px] leading-relaxed text-bg">{`curl -X POST $STOW/objects/obj_01K2…/links \\
  -H "Authorization: Bearer $KEY" \\
  -d '{"ttl_seconds": 3600, "max_downloads": 3}'

{ "id": "lnk_01K2…",
  "url": "https://…/s/lnk_01K2…",
  "expires_at": "2027-01-14T10:30:00Z",
  "max_downloads": 3 }`}</pre>
        </div>
      </Section>

      <Section id="plans-h" className="border-t border-line bg-surface-2/50">
        <h2 id="plans-h" className="text-balance text-4xl font-semibold tracking-tight text-ink">Free to start. Pay for room, not for features.</h2>
        <p className="mt-4 max-w-xl text-lg text-ink-2">Every plan has every feature. They differ only in quotas. Billing here is simulated.</p>
        <dl className="mt-10 grid gap-8 sm:grid-cols-3">
          {PLAN_ORDER.map((k) => <div key={k} className="border-t-2 border-ink pt-4"><dt className="text-lg font-semibold text-ink">{PLANS[k].name} <span className="text-sm font-normal text-ink-2">{formatMoney(PLANS[k].priceCents)} a month</span></dt><dd className="tnum mt-2 text-ink-2">{formatBytes(PLANS[k].limits.storageBytes)} storage, {formatNumber(PLANS[k].limits.objects)} objects</dd></div>)}
        </dl>
        <p className="mt-8"><Link href="/pricing" className="font-medium text-accent underline underline-offset-2">Compare the plans</Link></p>
      </Section>

      <Section id="where-h">
        <h2 id="where-h" className="max-w-2xl text-balance text-4xl font-semibold tracking-tight text-ink">Where to go next</h2>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[['/explore', 'Explore', 'Try the upload-and-share demo and see sample buckets and rules.'], ['/pricing', 'Pricing', 'Free, Pro and Team quotas side by side.'], ['/docs', 'Documentation', 'Quick start, uploads, policies, links, lifecycle, webhooks.'], ['/about', 'About', 'What Stow is and the rules it keeps.']].map(([h, t, d]) => <li key={h}><Link href={h!} className="block h-full rounded-xl border border-line p-5 hover:bg-surface-2/60"><span className="font-semibold text-ink">{t}</span><span className="mt-1 block text-sm text-ink-2">{d}</span></Link></li>)}
        </ul>
        <p className="mt-10 flex flex-wrap items-center gap-2 text-sm text-ink-2"><Chip state="available" /> means readable. Nothing else is.</p>
      </Section>
      <EndCta title="Make a bucket and share a file in five minutes." text="Sign-up takes a name, an email and a password. You start on the Free plan, with no card." />
    </>
  )
}
