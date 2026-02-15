import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getAuth } from '@/lib/server/session'
import { isProd } from '@/lib/env'
import { isDomainError } from '@/lib/errors'
import { emailProviderConfigured } from '@/lib/integrations/email'
import { verifyEmail } from '@/modules/identity'
import { LinkButton } from '@/components/ui/button'
import { Notice } from '@/components/ui/surface'
import { logoutAction } from '@/app/actions/shell'
import { AuthHeading } from '@/app/_components/auth-heading'
import { destinationFor } from '@/app/_lib/destination'
import { ResendForm } from './resend-form'

export const metadata: Metadata = { title: 'Confirm your email' }
export const dynamic = 'force-dynamic'

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { token } = await searchParams
  const auth = await getAuth()

  if (token) {
    let userId: string | null = null
    let problem: { code: string; message: string } | null = null
    try { userId = await verifyEmail(token) } catch (e) {
      if (!isDomainError(e)) throw e
      problem = { code: e.code, message: e.message }
    }
    // A reload of a used link by the same, now verified person is not an error.
    if (problem?.code === 'TOKEN_USED' && auth?.user.emailVerified) { userId = auth.user.id; problem = null }
    if (problem || !userId) {
      return (
        <>
          <AuthHeading title="This link did not work" description={problem?.message} />
          <div className="grid gap-3">
            {auth && !auth.user.emailVerified
              ? <><p className="text-sm text-ink-2">Send yourself a new link and use that one instead.</p><LinkButton href="/verify-email">Get a new link</LinkButton></>
              : <><p className="text-sm text-ink-2">Log in and ask for a new link from the page that follows.</p><LinkButton href="/login?next=/verify-email">Log in</LinkButton></>}
          </div>
        </>
      )
    }
    const mine = auth && !auth.session.mfaPending && auth.user.id === userId
    const href = mine ? await destinationFor({ ...auth.user, emailVerified: true }) : '/login'
    return (
      <>
        <AuthHeading title="Email confirmed" description={mine ? 'Your address is verified. You can now create and join organizations.' : 'Your address is verified. Log in to continue.'} />
        <LinkButton href={href}>{mine ? 'Continue' : 'Log in'}</LinkButton>
      </>
    )
  }

  if (!auth) redirect('/login?next=/verify-email')
  if (auth.session.mfaPending) redirect('/verify-otp?next=/verify-email')
  if (auth.user.emailVerified) redirect(await destinationFor(auth.user))
  const devInbox = !isProd() && !emailProviderConfigured()
  return (
    <>
      <AuthHeading title="Check your inbox" description={<>We sent a confirmation link to <strong className="font-semibold text-ink">{auth.user.email}</strong>. Open it to finish creating your account. The link works once and expires in 24 hours.</>} />
      <div className="grid gap-5">
        {devInbox && <Notice tone="accent" title="Development inbox" action={<LinkButton href="/dev/mail" variant="secondary" size="sm">Open dev inbox</LinkButton>}>No mail provider is configured, so the message is in the dev inbox.</Notice>}
        <ResendForm />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-2">
          <span>Wrong address?</span>
          <form action={logoutAction}><button type="submit" className="font-medium text-accent underline underline-offset-2">Log out and sign up again</button></form>
        </div>
      </div>
    </>
  )
}
