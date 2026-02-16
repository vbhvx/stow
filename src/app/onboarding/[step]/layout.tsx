import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Wordmark } from '@/components/brand'
import { logoutAction } from '@/app/actions/shell'
import { homeFor, requireAuth } from '@/lib/server/session'
import { ONBOARDING_STEPS, isStep, normalizeStep, stepHref, stepIndex } from '@/app/_lib/onboarding'
import { cn } from '@/lib/utils'
import { VerifyBanner } from '@/components/app/verify-banner'

export const dynamic = 'force-dynamic'

export default async function OnboardingLayout({ children, params }: { children: React.ReactNode; params: Promise<{ step: string }> }) {
  const { step } = await params
  // `tutorial` is the old name of the last step.
  if (step === 'tutorial') redirect(stepHref('checklist'))
  if (!isStep(step)) notFound()
  const { user } = await requireAuth({ next: stepHref(step), allowUnfinishedOnboarding: true })

  if (user.onboardingDone) redirect(await homeFor(user))
  // The stored step is the furthest one reached. Later steps are not open yet; earlier ones are.
  const furthest = normalizeStep(user.onboardingStep)
  if (stepIndex(step) > stepIndex(furthest)) redirect(stepHref(furthest))

  const current = stepIndex(step)
  const reached = user.onboardingDone ? current : stepIndex(normalizeStep(user.onboardingStep))
  return (
    <>
    {!user.emailVerified && <VerifyBanner email={user.email} showDevInbox={process.env.NODE_ENV !== 'production' && !process.env.RESEND_API_KEY} />}
    <div className="mx-auto min-h-dvh w-full max-w-2xl px-4 pb-16 sm:px-6">
      <header className="flex items-center justify-between gap-4 py-5">
        <Wordmark />
        <form action={logoutAction}><button type="submit" className="text-sm text-ink-2 hover:text-ink">Log out</button></form>
      </header>
      {!user.onboardingDone && (
        <nav aria-label="Setup progress" className="mb-8 border-b border-line pb-4">
          <ol className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
            {ONBOARDING_STEPS.map((s, i) => {
              const label = (
                <>
                  {i < current && <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 text-accent" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m3 8.5 3.2 3L13 4.5" /></svg>}
                  <span>{s.label}</span>
                  {i < current && <span className="sr-only">(done)</span>}
                  {i === current && <span className="sr-only">(current step)</span>}
                  {i > current && i <= reached && <span className="sr-only">(reached)</span>}
                </>
              )
              const cls = cn('flex items-center gap-1.5', i === current ? 'font-semibold text-ink' : i <= reached ? 'text-ink-2' : 'text-muted')
              return (
                <li key={s.key} aria-current={i === current ? 'step' : undefined}>
                  {i !== current && i <= reached
                    ? <Link href={stepHref(s.key)} className={cn(cls, 'underline-offset-2 hover:text-ink hover:underline')}>{label}</Link>
                    : <span className={cls}>{label}</span>}
                </li>
              )
            })}
          </ol>
          <p className="mt-2 text-[13px] text-muted">Step {current + 1} of {ONBOARDING_STEPS.length}</p>
        </nav>
      )}
      <main id="main">{children}</main>
    </div>
    </>
  )
}
