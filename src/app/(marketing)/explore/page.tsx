import type { Metadata } from 'next'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { EndCta } from '@/components/marketing/end-cta'
import { UploadShareDemo } from './demo'

export const metadata: Metadata = { title: 'Explore', description: 'Sample buckets, an upload-and-share demo you can run in your browser, and example lifecycle rules.' }

const BUCKETS = [
  { name: 'user-uploads', vis: 'Private', objects: '12,408', size: '38 GB', note: 'Avatars and attachments from your app. Image types only, 10 MB each, members upload, nobody lists it publicly.' },
  { name: 'app-assets', vis: 'Public read', objects: '312', size: '84 MB', note: 'Fonts, logos and build output served by URL. The one bucket here that is public on purpose.' },
  { name: 'nightly-backups', vis: 'Private', objects: '30', size: '210 GB', note: 'Database exports. A rule deletes anything older than 30 days.' },
]
const RULES = [
  { name: 'Scratch files', rule: 'Under tmp/ and older than 24 hours', action: 'Delete', preview: '142 objects, 1.2 GB' },
  { name: 'Old exports', rule: 'Tagged export and not read for 14 days', action: 'Delete', preview: '9 objects, 640 MB' },
  { name: 'Cold reports', rule: 'Under reports/ and older than 90 days', action: 'Mark cold', preview: '2,310 objects, 8.4 GB' },
]

export default function Explore() {
  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pb-8 pt-14 sm:px-6 sm:pt-20">
        <h1 className="max-w-3xl text-balance text-5xl font-semibold leading-[1.05] tracking-tight text-ink">See how it behaves before you sign up.</h1>
        <p className="mt-5 max-w-xl text-lg text-ink-2">Three sample buckets, a demo that runs in this page, and the kind of lifecycle rules people write.</p>
      </div>

      <section aria-labelledby="demo-h" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <h2 id="demo-h" className="text-3xl font-semibold tracking-tight text-ink">Upload a file and share it</h2>
        <p className="mb-6 mt-2 max-w-2xl text-ink-2">The same states the console shows, with a link that really counts down. It is a drawing of the product: nothing is uploaded.</p>
        <UploadShareDemo />
      </section>

      <section aria-labelledby="b-h" className="border-y border-line bg-surface-2/50">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 id="b-h" className="text-3xl font-semibold tracking-tight text-ink">Sample buckets</h2>
          <p className="mt-2 text-sm text-muted">Illustrative numbers, not a real customer.</p>
          <ul className="mt-8 divide-y divide-line border-y border-line">
            {BUCKETS.map((b) => (
              <li key={b.name} className="grid gap-2 py-5 sm:grid-cols-[14rem_1fr_9rem] sm:items-baseline sm:gap-6">
                <span className="font-mono text-[15px] font-semibold text-ink">{b.name}</span>
                <span className="text-ink-2">{b.note}</span>
                <span className="tnum text-sm text-ink-2"><Badge tone={b.vis === 'Private' ? 'neutral' : 'warn'}>{b.vis}</Badge><span className="mt-1 block">{b.objects} objects, {b.size}</span></span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="r-h" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 id="r-h" className="text-3xl font-semibold tracking-tight text-ink">Example lifecycle rules</h2>
        <p className="mt-2 max-w-2xl text-ink-2">Each one starts turned off and shows a dry-run count before you enable it.</p>
        <div className="mt-8 overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead className="border-b border-line bg-surface-2/60 text-[13px] text-muted"><tr><th className="px-4 py-2.5 font-medium">Rule</th><th className="px-4 py-2.5 font-medium">Matches</th><th className="px-4 py-2.5 font-medium">Then</th><th className="px-4 py-2.5 font-medium">Dry run says</th></tr></thead>
            <tbody className="divide-y divide-line">{RULES.map((r) => <tr key={r.name}><td className="px-4 py-3 font-medium text-ink">{r.name}</td><td className="px-4 py-3 text-ink-2">{r.rule}</td><td className="px-4 py-3">{r.action}</td><td className="tnum px-4 py-3 text-ink-2">{r.preview} would be affected</td></tr>)}</tbody>
          </table>
        </div>
        <p className="mt-6 text-sm text-ink-2">How it works in detail: <Link href="/docs/lifecycle-rules" className="font-medium text-accent underline underline-offset-2">Lifecycle rules</Link>.</p>
      </section>
      <EndCta />
    </>
  )
}
