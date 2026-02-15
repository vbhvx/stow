'use server'
import { revalidatePath } from 'next/cache'
import { DomainError } from '@/lib/errors'
import { updatePreferences, updateProfile } from '@/modules/identity'
import type { ActionState } from '@/lib/server/actions'
import { act, field } from '@/app/_lib/act'
import { authForAction } from '@/app/_lib/auth'
import { JOB_ROLES, USE_CASES } from '@/app/_lib/onboarding'

// Verification never blocks editing your own profile.
export async function updateProfileAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { user } = await authForAction({ allowUnverified: true })
    const company = field(fd, 'company').trim()
    const jobRole = field(fd, 'jobRole')
    if (company.length > 80) throw new DomainError('VALIDATION', 'Organization must be 80 characters or fewer.', { field: 'company' })
    if (jobRole && !(JOB_ROLES as readonly string[]).includes(jobRole)) throw new DomainError('VALIDATION', 'Choose a role from the list.', { field: 'jobRole' })
    await updateProfile(user.id, { displayName: field(fd, 'displayName'), locale: field(fd, 'locale') || undefined, timezone: field(fd, 'timezone') || undefined })
    // updatePreferences merges at the top level, so the whole profile object goes in each time.
    await updatePreferences(user.id, { profile: { ...(company ? { company } : {}), ...(jobRole ? { jobRole } : {}) } })
    revalidatePath('/app/settings/profile')
    return { ok: true, message: 'Profile saved.' }
  })
}

export async function updatePreferencesAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { user } = await authForAction({ allowUnverified: true })
    const theme = field(fd, 'theme')
    const useCase = USE_CASES.find((u) => u.key === field(fd, 'useCase'))?.key
    await updatePreferences(user.id, {
      ...(useCase ? { useCase } : {}),
      theme: (['system', 'light', 'dark'] as const).find((t) => t === theme) ?? 'system',
      // Account and security email is always on.
      notifications: { email: true, product: fd.has('n_product'), usageAlerts: fd.has('n_usage') },
    })
    revalidatePath('/app/settings/profile')
    return { ok: true, message: 'Preferences saved.' }
  })
}
