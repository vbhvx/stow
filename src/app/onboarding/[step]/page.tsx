import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Notice, Surface } from '@/components/ui/surface'
import { currentWorkspace, requireAuth } from '@/lib/server/session'
import { ChecklistList } from '@/app/_components/checklist-list'
import { RecheckVerification, ResendVerification } from '@/app/_components/resend-verification'
import { devMailAvailable, loadChecklist } from '@/app/_lib/checklist'
import { isStep, ONBOARDING_STEPS, stepHref, stepIndex } from '@/app/_lib/onboarding'
import { finishOnboardingAction } from './actions'
import { PreferencesStepForm, ProfileStepForm, WorkspaceStepForm } from './forms'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Set up your account' }

function Heading({ title, back, children }: { title: string; back?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-7">
      {back && <Link href={back} className="mb-3 inline-block text-sm text-ink-2 underline underline-offset-2 hover:text-ink">Back to the previous step</Link>}
      <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
      {children && <p className="mt-2 max-w-xl text-sm text-ink-2">{children}</p>}
    </div>
  )
}

export default async function OnboardingStepPage({ params }: { params: Promise<{ step: string }> }) {
  const { step } = await params
  if (!isStep(step)) notFound()
  const { user } = await requireAuth({ next: stepHref(step), allowUnfinishedOnboarding: true })
  const back = user.onboardingDone || step === 'profile' ? undefined : stepHref(ONBOARDING_STEPS[stepIndex(step) - 1]!.key)

  if (step === 'profile') {
    const p = user.preferences.profile
    return (
      <>
        <Heading title="Tell us about you">Your name shows next to what you do in a workspace, such as links you make and files you upload.</Heading>
        <ProfileStepForm displayName={user.displayName} timezone={user.timezone} locale={user.locale} detect={user.timezone === 'UTC'} company={p?.company} jobRole={p?.jobRole} />
      </>
    )
  }

  if (step === 'preferences') {
    const n = user.preferences.notifications
    return (
      <>
        <Heading title="Choose your preferences" back={back}>You can change any of this later under Settings, Profile.</Heading>
        <PreferencesStepForm useCase={user.preferences.useCase} theme={user.preferences.theme ?? 'system'} notifications={{ product: n?.product ?? false, usageAlerts: n?.usageAlerts ?? true }} />
      </>
    )
  }

  const w = await currentWorkspace(user)
  if (!w) notFound()

  if (step === 'workspace') {
    const sample = ({ app_assets: 'app-assets', user_uploads: 'user-uploads', backups: 'backups' } as Record<string, string>)[user.preferences.useCase ?? ''] ?? 'my-first-bucket'
    return (
      <>
        <Heading title="Name your workspace and first bucket" back={back}>A workspace holds your buckets, members, keys and plan. A bucket is a named container for objects.</Heading>
        {user.preferences.chosenPlan && user.preferences.chosenPlan !== 'free' && (
          <div className="mb-6"><Notice tone="accent" title={`You chose the ${user.preferences.chosenPlan} plan`}>It starts on Free. Switch under Settings, Subscription once a simulated card is on file. No money moves.</Notice></div>
        )}
        <WorkspaceStepForm defaultName={w.ctx.name} defaultBucket={user.preferences.useCase ? sample : 'my-first-bucket'} />
      </>
    )
  }

  const list = await loadChecklist(user, w.ctx)
  const devMail = devMailAvailable()
  return (
    <>
      <Heading title="Your launch checklist" back={back}>Six steps, done for real in {w.ctx.name}. Each one checks itself off. You can finish now: the same list stays on your dashboard.</Heading>
      {!user.emailVerified && (
        <div className="mb-6">
          <Notice tone="warn" title="Verify your email to create links and API keys">
            <p>We sent a link to <span className="font-medium text-ink">{user.email}</span>.</p>
            <div className="mt-3 grid gap-3 sm:flex sm:flex-wrap sm:items-start sm:gap-x-6">
              <ResendVerification devMail={devMail} />
              <RecheckVerification path={stepHref('checklist')} />
            </div>
          </Notice>
        </div>
      )}
      <Surface className="p-5">
        <p className="mb-4 text-sm text-ink-2" aria-live="polite">{list.done} of {list.total} done</p>
        <ChecklistList list={list} devMail={devMail} interactive unverified={!user.emailVerified} />
      </Surface>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <form action={finishOnboardingAction}><Button type="submit">Finish onboarding</Button></form>
        <p className="text-sm text-muted">Opens your dashboard.</p>
      </div>
    </>
  )
}
