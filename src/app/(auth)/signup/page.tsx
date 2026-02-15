import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { optionalAuth } from '@/lib/server/session'
import { Notice } from '@/components/ui/surface'
import { AuthHeading } from '@/app/_components/auth-heading'
import { destinationFor } from '@/app/_lib/destination'
import { PLANS, PLAN_ORDER, formatBytes } from '@/modules/plans'
import { formatMoney, formatNumber } from '@/lib/utils'
import { OAuthButtons } from '../_components/oauth-buttons'
import { SignupForm } from './signup-form'

export const metadata: Metadata = { title: 'Create account' }

export default async function SignupPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams
  const auth = await optionalAuth()
  if (auth) redirect(await destinationFor(auth.user, sp.next))
  const next = sp.next?.startsWith('/') && !sp.next.startsWith('//') ? sp.next : undefined
  // Only the three real plan keys are honoured; anything else is ignored.
  const plan = PLAN_ORDER.map((k) => PLANS[k]).find((p) => p.key === sp.plan)
  return (
    <>
      <AuthHeading title="Create your account" description="You get a personal workspace right away. Confirm your email to create API keys and signed links." />
      {plan && (
        <div className="mb-5">
          <Notice tone="accent" title={`You chose the ${plan.name} plan`}>
            {plan.priceCents === 0 ? 'It is free.' : `${formatMoney(plan.priceCents)} per month, simulated: no payment is taken.`} {formatBytes(plan.limits.storageBytes)} of storage and {formatNumber(plan.limits.objects)} objects. Your account starts on Free; add a simulated card in Billing to switch.
          </Notice>
        </div>
      )}
      {sp.email && <div className="mb-5"><Notice tone="accent" title="Use the invited address">This invitation was sent to {sp.email}. Sign up with that address to accept it.</Notice></div>}
      <OAuthButtons next={next} verb="Sign up" />
      <SignupForm defaultEmail={sp.email} plan={plan?.key} next={next} />
      <p className="mt-6 text-sm text-ink-2">Already have an account? <Link className="font-medium text-accent underline underline-offset-2" href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'}>Log in</Link></p>
    </>
  )
}
