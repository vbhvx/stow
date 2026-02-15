import type { Metadata } from 'next'
import { EndCta } from '@/components/marketing/end-cta'

export const metadata: Metadata = { title: 'About', description: 'What Stow is and the rules it keeps.' }

const PRINCIPLES = [
  ['Private first.', 'A bucket is closed until you open it. Public read is a deliberate, visible setting on one bucket.'],
  ['Readable means verified.', 'A file cannot be read until its size, checksum and type have been checked. Until then it is not available.'],
  ['Links are temporary on purpose.', 'A link lasts at most seven days, can be limited and revoked, and dies with its file.'],
  ['Cleanup is configured, not coded.', 'Retention rules live next to the data, with a dry run, so applications do not each reinvent them.'],
  ['Say what is simulated.', 'Billing, email and cloud storage are stand-ins in this build, and the product says so wherever it matters.'],
]

export default function About() {
  return (
    <>
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-24">
        <h1 className="text-balance text-5xl font-semibold leading-[1.05] tracking-tight text-ink">Storage rules belong in one place.</h1>
        <p className="mt-6 text-lg text-ink-2">Most applications end up with the same code scattered through their business logic: size and type checks, who may read which file, share links that expire, cleanup of files nobody needs. Stow is that code, as a service, so retention and permissions are settings rather than features you build again.</p>
        <p className="mt-4 text-lg text-ink-2">Stow owns who may read or write which object, for how long, and when it is deleted. A storage provider owns the bytes. Here that provider is a folder on disk behind an interface, so a cloud one can take its place later.</p>
        <h2 className="mt-14 text-3xl font-semibold tracking-tight text-ink">What it promises</h2>
        <dl className="mt-6 divide-y divide-line border-y border-line">{PRINCIPLES.map(([t, d]) => <div key={t} className="grid gap-1 py-5 sm:grid-cols-[15rem_1fr] sm:gap-6"><dt className="font-semibold text-ink">{t}</dt><dd className="text-ink-2">{d}</dd></div>)}</dl>
        <h2 className="mt-14 text-3xl font-semibold tracking-tight text-ink">Who it is for</h2>
        <p className="mt-4 text-ink-2">Developers who need uploads, downloads and cleanup without building them, and the teammates who browse, share and audit what is stored. Recipients of a link never need an account.</p>
      </div>
      <EndCta />
    </>
  )
}
