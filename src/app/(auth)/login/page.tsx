import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { optionalAuth, safeNext } from '@/lib/server/session'
import { Notice } from '@/components/ui/surface'
import { AuthHeading } from '@/app/_components/auth-heading'
import { destinationFor } from '@/app/_lib/destination'
import { OAuthButtons } from '../_components/oauth-buttons'
import { LoginForm } from './login-form'

export const metadata: Metadata = { title: 'Log in' }

const ERRORS: Record<string, string> = {
  oauth: 'We could not sign you in with that provider. Try again, or log in with your email and password.',
  oauth_email: 'That provider account has no verified email address, so it cannot be used to sign in. Verify the address with the provider, or log in with email.',
}
const NOTICES: Record<string, string> = {
  'password-reset': 'Your password was changed. Log in with the new one.',
  'signed-out': 'You are signed out.',
  deactivated: 'Your account is deactivated. Log in and choose "Reactivate and log in" to turn it back on.',
  'account-deleted': 'Your account was deleted.',
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams
  const next = safeNext(sp.next, '') || undefined
  const auth = await optionalAuth()
  if (auth) redirect(await destinationFor(auth.user, next))
  return (
    <>
      <AuthHeading title="Log in" description={next?.startsWith('/invite/') ? 'Log in with the address the invitation was sent to.' : 'Welcome back.'} />
      {sp.error && ERRORS[sp.error] && <div className="mb-5"><Notice tone="deny">{ERRORS[sp.error]}</Notice></div>}
      {sp.notice && NOTICES[sp.notice] && <div className="mb-5"><Notice tone="accent">{NOTICES[sp.notice]}</Notice></div>}
      <OAuthButtons next={next} />
      <LoginForm next={next} defaultEmail={sp.email} />
      <p className="mt-6 text-sm text-ink-2">New here? <Link className="font-medium text-accent underline underline-offset-2" href={next ? `/signup?next=${encodeURIComponent(next)}${sp.email ? `&email=${encodeURIComponent(sp.email)}` : ''}` : '/signup'}>Create an account</Link></p>
    </>
  )
}
