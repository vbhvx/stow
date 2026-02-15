import type { Metadata } from 'next'
import Link from 'next/link'
import { StatusBadge } from '@/components/ui/badge'
import { EmptyState, PageHeader, SectionTitle, Surface } from '@/components/ui/surface'
import { requireWorkspace } from '@/lib/server/session'
import { timeAgo } from '@/lib/utils'
import { listThreads } from '@/modules/inbox'
import { NewThreadForm } from './forms'

export const metadata: Metadata = { title: 'Inbox' }

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ subject?: string }> }) {
  const sp = await searchParams
  const { ctx } = await requireWorkspace('/app/inbox', 'support.use')
  const threads = await listThreads(ctx)
  return (
    <>
      <PageHeader title="Inbox" description="Your conversations with support. Support is simulated in this build: you get an automatic acknowledgement, and your messages are saved." />
      {threads.length === 0 ? <EmptyState title="No conversations" description="Ask a question below, or from Help and support." /> : (
        <Surface>
          <ul className="divide-y divide-line">
            {threads.map((t) => (
              <li key={t.id}>
                <Link href={`/app/inbox/${t.id}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3.5 hover:bg-surface-2/60">
                  <span className="min-w-0"><span className="block font-medium text-ink">{t.subject}</span><span className="block truncate text-sm text-ink-2">{t.lastBody}</span></span>
                  <span className="flex items-center gap-3"><StatusBadge status={t.status} /><time className="tnum text-[13px] text-muted" dateTime={t.updatedAt.toISOString()}>{timeAgo(t.updatedAt)}</time></span>
                </Link>
              </li>
            ))}
          </ul>
        </Surface>
      )}
      <section className="mt-10"><SectionTitle title="New conversation" /><NewThreadForm defaultSubject={sp.subject} /></section>
    </>
  )
}
