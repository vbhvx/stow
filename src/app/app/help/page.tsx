import type { Metadata } from 'next'
import Link from 'next/link'
import { buttonClass } from '@/components/ui/button'
import { EmptyState, PageHeader, SectionTitle } from '@/components/ui/surface'
import { requireWorkspace } from '@/lib/server/session'
import { searchHelp } from '@/lib/help'

export const metadata: Metadata = { title: 'Help and support' }

export default async function HelpPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = '' } = await searchParams
  await requireWorkspace('/app/help')
  const results = searchHelp(q)
  return (
    <>
      <PageHeader title="Help and support" description="Search short answers, read the documentation, or write to support." actions={<Link href="/docs" className={buttonClass('secondary', 'md')}>Documentation</Link>} />
      <form role="search" action="/app/help" className="mb-8 flex max-w-xl items-end gap-3">
        <label className="grid flex-1 gap-1 text-sm font-medium text-ink">Search help<input name="q" defaultValue={q} placeholder="signed link, quota, restore" className="h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm font-normal" /></label>
        <button className={buttonClass('secondary', 'md')} type="submit">Search</button>
      </form>
      {results.length === 0 ? <EmptyState title="No answer matches" description="Write to support below and say what you were trying to do." /> : (
        <ul className="grid max-w-3xl gap-3">
          {results.map((a) => (
            <li key={a.slug}>
              <details className="group rounded-xl border border-line bg-surface p-4 open:bg-surface" open={results.length === 1 || !!q}>
                <summary className="cursor-pointer list-none text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden"><span aria-hidden className="mr-2 text-muted group-open:hidden">+</span><span aria-hidden className="mr-2 hidden text-muted group-open:inline">&minus;</span>{a.title}</summary>
                <div className="mt-3 grid gap-2 text-sm text-ink-2">{a.body.map((p, i) => <p key={i}>{p}</p>)}{a.docs && <p><Link href={a.docs} className="font-medium text-ink underline underline-offset-2">Read the documentation</Link></p>}</div>
              </details>
            </li>
          ))}
        </ul>
      )}
      <section className="mt-12 max-w-3xl">
        <SectionTitle title="Still stuck?" description="Open a conversation. It lands in your inbox, where you can reply, close and reopen it." />
        <Link href={`/app/inbox${q ? `?subject=${encodeURIComponent(q)}` : ''}`} className={buttonClass('primary', 'md')}>Write to support</Link>
      </section>
    </>
  )
}
