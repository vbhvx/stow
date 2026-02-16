import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { Wordmark } from '@/components/brand'
import { LinkButton } from '@/components/ui/button'
import { Surface } from '@/components/ui/surface'
import { formatDateTime } from '@/lib/utils'
import { peekLink } from '@/modules/links'
import { formatBytes } from '@/modules/plans'

export const metadata: Metadata = { title: 'Shared file', robots: { index: false, follow: false }, referrer: 'no-referrer' }
export const dynamic = 'force-dynamic'

const COPY: Record<string, { title: string; body: string }> = {
  expired: { title: 'This link has expired', body: 'Links last a limited time. Ask the person who sent it for a new one.' },
  revoked: { title: 'This link is no longer active', body: 'It was revoked, or the file behind it was deleted.' },
  limit_reached: { title: 'This link has been used up', body: 'It had a download limit and that limit was reached. Ask the sender for a new one.' },
  unavailable: { title: 'This file is not available', body: 'It may still be processing, or the sender paused it. Try again later.' },
  ip_denied: { title: 'This link cannot be opened from your network', body: 'The sender limited it to certain addresses.' },
  invalid: { title: 'This link is not valid', body: 'Check that the whole address was copied. A link that was edited does not work.' },
}

/** The public landing page for a signed link. Opening it does not count as a download; pressing the button does. */
export default async function SharedFile({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const h = await headers()
  const peek = await peekLink(token, { ip: h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || undefined })
  return (
    <main id="main" className="mx-auto grid min-h-dvh max-w-md content-center gap-8 px-4 py-10">
      <Wordmark />
      {peek.state === 'ok' ? (
        <>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">Someone shared a file with you</h1>
            <p className="mt-2 text-sm text-ink-2">You do not need an account. The link works until {formatDateTime(peek.expiresAt!)}{peek.remaining != null ? `, and has ${peek.remaining} download${peek.remaining === 1 ? '' : 's'} left` : ''}.</p>
          </div>
          <Surface className="grid gap-1 p-5">
            <p className="break-all text-base font-medium text-ink">{peek.fileName}</p>
            <p className="tnum text-sm text-ink-2">{formatBytes(peek.sizeBytes!)}, {peek.contentType}</p>
          </Surface>
          <LinkButton href={`/dl/${encodeURIComponent(token)}`} size="lg" className="w-full">Download</LinkButton>
          <p className="text-[13px] text-muted">Only open files from people you trust. This download is recorded with your network address.</p>
        </>
      ) : (
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{COPY[peek.state]?.title ?? 'This link did not work'}</h1>
          <p className="mt-2 text-sm text-ink-2">{COPY[peek.state]?.body}</p>
        </div>
      )}
    </main>
  )
}
