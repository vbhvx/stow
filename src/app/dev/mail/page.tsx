import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Wordmark } from '@/components/brand'
import { buttonClass } from '@/components/ui/button'
import { EmptyState, Surface } from '@/components/ui/surface'
import { env } from '@/lib/env'
import { listDevMail } from '@/lib/integrations/email'
import { formatDateTime, timeAgo } from '@/lib/utils'
import { AutoRefresh } from './auto-refresh'

export const metadata: Metadata = { title: 'Dev inbox', robots: { index: false } }
export const dynamic = 'force-dynamic'

/** Development only: every email the app would have sent. No sign-in needed, and 404 in production or with a real mail provider. */
export default async function DevMailPage() {
  const e = env()
  if (e.NODE_ENV === 'production' || e.RESEND_API_KEY) notFound()
  const mail = await listDevMail(50)
  return (
    <main id="main" className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <Wordmark />
        <AutoRefresh />
      </div>
      <h1 className="text-2xl font-semibold tracking-tight text-ink">Dev inbox</h1>
      <p className="mt-1 max-w-xl text-sm text-ink-2">Messages Stow would send by email appear here, newest first. Nothing leaves this machine. Add a mail provider key to send real email; this page then turns itself off.</p>
      <ul className="mt-8 grid gap-4">
        {mail.length === 0 && <li><EmptyState title="No messages yet" description="Sign up, request a password reset or invite a teammate, and the email shows up here within a few seconds." /></li>}
        {mail.map((m) => (
          <li key={m.id}>
            <Surface className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <h2 className="text-base font-semibold text-ink">{m.subject}</h2>
                <time className="tnum text-[13px] text-muted" dateTime={new Date(m.createdAt).toISOString()} title={formatDateTime(m.createdAt)}>{timeAgo(m.createdAt)}</time>
              </div>
              <p className="mt-0.5 text-sm text-ink-2">To <span className="break-all text-ink">{m.to}</span></p>
              <pre className="mt-4 whitespace-pre-wrap break-words rounded-lg bg-surface-2 p-4 font-sans text-sm leading-6 text-ink">{m.body}</pre>
              {m.link && (
                <div className="mt-4 grid gap-2">
                  <a href={m.link} className={buttonClass('primary', 'md', 'w-fit max-w-full')}>Open the link in this email</a>
                  <p className="break-all font-mono text-xs text-muted">{m.link}</p>
                </div>
              )}
            </Surface>
          </li>
        ))}
      </ul>
    </main>
  )
}
