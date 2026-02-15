export const ONBOARDING_STEPS = [
  { key: 'profile', label: 'Profile' },
  { key: 'preferences', label: 'Preferences' },
  { key: 'workspace', label: 'Workspace' },
  { key: 'checklist', label: 'Launch checklist' },
] as const
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number]['key']

/** Routes that exist. `tutorial` is the old name of `checklist` and only redirects. */
export const isStep = (s: string): s is OnboardingStep => ONBOARDING_STEPS.some((x) => x.key === s)

/** Stored `user.onboardingStep` values: the four steps, plus the old `tutorial`, which now means `checklist`. Anything else counts as the first step. */
export function normalizeStep(s: string | null | undefined): OnboardingStep {
  if (s === 'tutorial') return 'checklist'
  return s && isStep(s) ? s : 'profile'
}
export const stepIndex = (s: OnboardingStep) => ONBOARDING_STEPS.findIndex((x) => x.key === s)

/** What to store after finishing `done`: never moves the furthest-reached step backwards. */
export function nextStored(stored: string | null | undefined, done: OnboardingStep): OnboardingStep {
  const next = ONBOARDING_STEPS[Math.min(stepIndex(done) + 1, ONBOARDING_STEPS.length - 1)]!.key
  return stepIndex(next) > stepIndex(normalizeStep(stored)) ? next : normalizeStep(stored)
}
export const stepHref = (s: OnboardingStep) => `/onboarding/${s}`

export const JOB_ROLES = ['Founder', 'Engineer', 'Product', 'Security', 'Operations', 'Other'] as const
export const USE_CASES = [
  { key: 'app_assets', label: 'App assets', hint: 'Images, fonts and build output your product serves.' },
  { key: 'user_uploads', label: 'User uploads', hint: 'Files your customers send you: avatars, documents, attachments.' },
  { key: 'backups', label: 'Backups', hint: 'Exports and archives you keep for a while and then drop.' },
] as const
