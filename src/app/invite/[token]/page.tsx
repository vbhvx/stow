import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Wordmark } from '@/components/brand'
import { Button, LinkButton } from '@/components/ui/button'
import { DescriptionList, Notice, Surface } from '@/components/ui/surface'
import { StatusBadge } from '@/components/ui/badge'
import { getAuth } from '@/lib/server/session'
import { formatDateTime } from '@/lib/utils'
import { previewInvitation } from '@/modules/workspaces'
import { normalizeEmail } from '@/modules/identity'
import { AcceptForm } from './accept-form'
import { startInviteAction, switchAccountAction } from './actions'

export const metadata: Metadata = { title: 'Invitation', robots: { index: false } }
export const dynamic = 'force-dynamic'

const STATE_COPY: Record<string, { title: string; body: string }> = {
  accepted: { title: 'This invitation was already used', body: 'Whoever it was sent to has accepted it. If that was you, log in and open the workspace from your console.' },
  revoked: { title: 'This invitation was withdrawn', body: 'An admin cancelled it. Ask them to send a new one if you still need access.' },
  expired: { title: 'This invitation has expired', body: 'Invitations stay valid for 7 days. Ask an admin of the organization to send a new one.' },
}

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const preview = await previewInvitation(token).catch(() => null)
  const auth = await getAuth()
  if (auth?.session.mfaPending) redirect(`/verify-otp?next=${encodeURIComponent(`/invite/${token}`)}`)

  return (
    <main id="main" className="mx-auto grid min-h-dvh max-w-md content-start gap-8 px-4 py-8 sm:py-14">
      <Wordmark />
      {!preview ? (
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">This invitation link is not valid</h1>
          <p className="mt-2 text-sm text-ink-2">Check that the whole link was copied, or ask the person who invited you to send it again.</p>
          <div className="mt-6"><LinkButton href={auth ? '/app' : '/login'} variant="secondary">{auth ? 'Go to my console' : 'Log in'}</LinkButton></div>
        </div>
      ) : (
        <>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              {preview.state === 'pending' ? <>Join {preview.workspaceName}</> : STATE_COPY[preview.state]?.title}
            </h1>
            <p className="mt-2 text-sm text-ink-2">
              {preview.state === 'pending'
                ? <>{preview.inviterName ?? 'An admin'} invited you to {preview.workspaceName} on Stow.</>
                : STATE_COPY[preview.state]?.body}
            </p>
          </div>
          <Surface className="p-5">
            <DescriptionList items={[
              { label: 'Workspace', value: preview.workspaceName },
              { label: 'Your role', value: preview.roleName },
              { label: 'Invited by', value: preview.inviterName ?? 'An organization admin' },
              { label: 'Sent to', value: <span className="break-all">{preview.email}</span> },
              { label: preview.state === 'expired' ? 'Expired' : 'Valid until', value: <time dateTime={new Date(preview.expiresAt).toISOString()}>{formatDateTime(preview.expiresAt)}</time> },
              { label: 'Status', value: <StatusBadge status={preview.state} /> },
            ]} />
          </Surface>

          {preview.state === 'pending' && !auth && (
            <div className="grid gap-3">
              <p className="text-sm text-ink-2">Use the address this invitation was sent to ({preview.email}). We keep the invitation for 10 minutes while you sign in.</p>
              <form action={startInviteAction.bind(null, token, 'login')}><Button type="submit" className="w-full">Log in to accept</Button></form>
              <form action={startInviteAction.bind(null, token, 'signup')}><Button type="submit" variant="secondary" className="w-full">Create an account</Button></form>
            </div>
          )}

          {preview.state === 'pending' && auth && !auth.user.emailVerified && (
            <Notice tone="warn" title="Confirm your email first" action={<LinkButton href="/verify-email" size="sm">Confirm email</LinkButton>}>
              You are signed in as {auth.user.email}. Verify that address to accept this invitation.
            </Notice>
          )}

          {preview.state === 'pending' && auth && auth.user.emailVerified && normalizeEmail(auth.user.email) === normalizeEmail(preview.email) && (
            <AcceptForm token={token} orgName={preview.workspaceName} />
          )}

          {preview.state === 'pending' && auth && auth.user.emailVerified && normalizeEmail(auth.user.email) !== normalizeEmail(preview.email) && (
            <div className="grid gap-3">
              <Notice tone="warn" title="This invitation is for a different address">
                It was sent to {preview.email}, but you are signed in as {auth.user.email}. Log out and sign in with the invited address to accept it.
              </Notice>
              <form action={switchAccountAction.bind(null, token)}><Button type="submit" variant="secondary" className="w-full">Log out and switch account</Button></form>
            </div>
          )}

          {preview.state !== 'pending' && (
            <div><LinkButton href={auth ? '/app' : '/login'} variant="secondary">{auth ? 'Go to my console' : 'Log in'}</LinkButton></div>
          )}
        </>
      )}
      <p className="text-[13px] text-muted">Questions? <Link href="/contact" className="underline underline-offset-2">Contact support</Link>.</p>
    </main>
  )
}
