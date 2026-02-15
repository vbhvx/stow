import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { StatusBadge } from '@/components/ui/badge'
import { PageHeader, Surface } from '@/components/ui/surface'
import { DomainError } from '@/lib/errors'
import { requireWorkspace } from '@/lib/server/session'
import { cn, formatDateTime } from '@/lib/utils'
import { getThread } from '@/modules/inbox'
import { ReplyForm, StatusForm } from '../forms'

export const metadata: Metadata = { title: 'Conversation' }

export default async function ThreadPage({ params }: { params: Promise<{ threadId: string }> }) {
  const { threadId } = await params
  const { ctx } = await requireWorkspace(`/app/inbox/${threadId}`, 'support.use')
  let t
  try { t = await getThread(ctx, threadId) } catch (e) { if (e instanceof DomainError && e.code === 'NOT_FOUND') notFound(); throw e }
  return (
    <>
      <PageHeader title={t.thread.subject} description={<span className="flex items-center gap-2"><StatusBadge status={t.thread.status} /><Link href="/app/inbox" className="underline underline-offset-2">All conversations</Link></span>} actions={<StatusForm id={t.thread.id} status={t.thread.status} />} />
      <ol className="mb-8 grid max-w-2xl gap-3">
        {t.messages.map((m) => (
          <li key={m.id} className={cn('rounded-xl border p-4', m.authorType === 'support' ? 'border-line bg-surface-2/60' : 'border-line bg-surface')}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px] text-muted"><span className="font-medium text-ink">{m.authorName}</span><time dateTime={m.createdAt.toISOString()}>{formatDateTime(m.createdAt)}</time></div>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink">{m.body}</p>
          </li>
        ))}
      </ol>
      {t.thread.status === 'open' ? <Surface className="max-w-2xl p-5"><ReplyForm id={t.thread.id} /></Surface> : <p className="text-sm text-ink-2">This conversation is closed. Reopen it to reply.</p>}
    </>
  )
}
