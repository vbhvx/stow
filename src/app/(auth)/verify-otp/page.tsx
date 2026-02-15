import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getAuth, safeNext } from '@/lib/server/session'
import { isProd } from '@/lib/env'
import { emailProviderConfigured } from '@/lib/integrations/email'
import { mfaStatus } from '@/modules/identity/mfa'
import { logoutAction } from '@/app/actions/shell'
import { AuthHeading } from '@/app/_components/auth-heading'
import { destinationFor } from '@/app/_lib/destination'
import { OtpForm } from './otp-form'

export const metadata: Metadata = { title: 'Confirm it is you' }
export const dynamic = 'force-dynamic'

export default async function VerifyOtpPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams
  const next = safeNext(sp.next, '') || undefined
  const auth = await getAuth()
  if (!auth) redirect(next ? `/login?next=${encodeURIComponent(next)}` : '/login')
  if (!auth.session.mfaPending) redirect(await destinationFor(auth.user, next))
  const s = await mfaStatus(auth.user.id)
  const methods: ('totp' | 'email' | 'recovery')[] = [...(s.totp ? ['totp' as const] : []), 'email', ...(s.totp ? ['recovery' as const] : [])]
  return (
    <>
      <AuthHeading title="Confirm it is you" description="Your password was right. This account has two-step sign-in turned on, so one more check is needed." />
      <OtpForm methods={methods} next={next} email={auth.user.email} devInbox={!isProd() && !emailProviderConfigured()} />
      <form action={logoutAction} className="mt-6 text-sm text-ink-2">
        Not you? <button type="submit" className="font-medium text-accent underline underline-offset-2">Cancel and log out</button>
      </form>
    </>
  )
}
