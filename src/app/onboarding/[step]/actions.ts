'use server'
import { redirect } from 'next/navigation'
import { tx } from '@/lib/db'
import { DomainError } from '@/lib/errors'
import { currentWorkspace } from '@/lib/server/session'
import { setOnboardingStep, updatePreferences, updateProfile, type User } from '@/modules/identity'
import { createBucket } from '@/modules/buckets'
import { renameWorkspace } from '@/modules/workspaces'
import type { ActionState } from '@/lib/server/actions'
import { act, field } from '@/app/_lib/act'
import { authForAction } from '@/app/_lib/auth'
import { JOB_ROLES, USE_CASES, nextStored, normalizeStep, stepIndex, stepHref, type OnboardingStep } from '@/app/_lib/onboarding'

/** Onboarding actions work without a verified email: verification never blocks these steps. */
const auth = () => authForAction({ allowUnverified: true })

/** Steps cannot be done ahead of time, not even by posting to the action directly. */
function assertReached(user: User, step: OnboardingStep) {
  if (user.onboardingDone) return
  if (stepIndex(normalizeStep(user.onboardingStep)) < stepIndex(step)) throw new DomainError('FORBIDDEN', 'Finish the earlier steps first.')
}

/** Moves the furthest-reached step forward after `done`, never backward, then opens the next page. */
async function advance(user: User, done: OnboardingStep, next: OnboardingStep): Promise<never> {
  if (!user.onboardingDone) await setOnboardingStep(user.id, nextStored(user.onboardingStep, done))
  redirect(stepHref(next))
}

export async function saveProfileStepAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { user } = await auth()
    assertReached(user, 'profile')
    const company = field(fd, 'company').trim()
    const jobRole = field(fd, 'jobRole')
    if (company.length > 80) throw new DomainError('VALIDATION', 'Company must be 80 characters or fewer.', { field: 'company' })
    if (jobRole && !(JOB_ROLES as readonly string[]).includes(jobRole)) throw new DomainError('VALIDATION', 'Choose a role from the list.', { field: 'jobRole' })
    await updateProfile(user.id, { displayName: field(fd, 'displayName'), locale: field(fd, 'locale') || undefined, timezone: field(fd, 'timezone') || undefined })
    // updatePreferences merges at the top level, so the whole profile object goes in each time.
    await updatePreferences(user.id, { profile: { ...(company ? { company } : {}), ...(jobRole ? { jobRole } : {}) } })
    return advance(user, 'profile', 'preferences')
  })
}

export async function savePreferencesStepAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { user } = await auth()
    assertReached(user, 'preferences')
    const theme = field(fd, 'theme')
    const useCase = USE_CASES.find((u) => u.key === field(fd, 'useCase'))?.key
    await updatePreferences(user.id, {
      useCase,
      theme: (['system', 'light', 'dark'] as const).find((t) => t === theme) ?? 'system',
      // Account and security email is always on, so `email` is always true.
      notifications: { email: true, product: fd.has('n_product'), usageAlerts: fd.has('n_usage') },
    })
    return advance(user, 'preferences', 'workspace')
  })
}

/** Step 3: names the personal workspace and creates the first bucket (private unless the person picks public read). */
export async function saveWorkspaceStepAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { user } = await auth()
    assertReached(user, 'workspace')
    const w = await currentWorkspace(user)
    if (!w) throw new DomainError('NOT_FOUND', 'No workspace found.')
    const ctx = w.ctx
    const name = field(fd, 'name').trim()
    if (name && name !== ctx.name) await renameWorkspace(ctx, name)
    const bucket = field(fd, 'bucket').trim().toLowerCase() || 'my-first-bucket'
    const visibility = field(fd, 'visibility') === 'public_read' ? 'public_read' : 'private'
    const exists = await tx((t) => t.one(`SELECT 1 FROM buckets WHERE workspace_id = $1 AND deleted_at IS NULL AND slug = $2`, [ctx.workspaceId, bucket]), { readOnly: true })
    if (!exists) await createBucket(ctx, { slug: bucket, visibility })
    return advance(user, 'workspace', 'checklist')
  })
}

/** Finishing is allowed with unchecked items: the same checklist stays on the dashboard as "Get started". */
export async function finishOnboardingAction(): Promise<void> {
  const { user } = await auth()
  assertReached(user, 'checklist')
  await setOnboardingStep(user.id, 'checklist', true)
  redirect('/app')
}
