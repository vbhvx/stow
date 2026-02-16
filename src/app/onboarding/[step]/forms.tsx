'use client'
import { ActionForm, FormMessage, SelectField, SubmitButton, TextField } from '@/components/ui/form'
import { ProfileFields } from '@/app/_components/profile-fields'
import { NotificationFields, UseCaseField, ThemePicker } from '@/app/_components/preferences-fields'
import { savePreferencesStepAction, saveProfileStepAction, saveWorkspaceStepAction } from './actions'

export function ProfileStepForm({ displayName, timezone, locale, detect, company, jobRole }: {
  displayName: string; timezone: string; locale: string; detect: boolean; company?: string; jobRole?: string
}) {
  return (
    <ActionForm action={saveProfileStepAction} className="grid gap-5">
      <ProfileFields displayName={displayName} timezone={timezone} locale={locale} detect={detect} work={{ company, jobRole }} />
      <FormMessage />
      <div><SubmitButton pendingLabel="Saving">Save and continue</SubmitButton></div>
    </ActionForm>
  )
}

export function PreferencesStepForm({ useCase, theme, notifications }: {
  useCase?: string; theme: 'system' | 'light' | 'dark'; notifications: { product: boolean; usageAlerts: boolean }
}) {
  return (
    <ActionForm action={savePreferencesStepAction} className="grid gap-7">
      <UseCaseField defaultValue={useCase} />
      <ThemePicker defaultValue={theme} />
      <NotificationFields {...notifications} />
      <FormMessage />
      <div><SubmitButton pendingLabel="Saving">Save and continue</SubmitButton></div>
    </ActionForm>
  )
}

/** Workspace name, first bucket name and visibility. Private is the default and the safe choice. */
export function WorkspaceStepForm({ defaultName, defaultBucket }: { defaultName: string; defaultBucket: string }) {
  return (
    <ActionForm action={saveWorkspaceStepAction} className="grid gap-4">
      <TextField name="name" label="Workspace name" defaultValue={defaultName} required maxLength={80} autoComplete="off" />
      <TextField name="bucket" label="First bucket name" defaultValue={defaultBucket} required maxLength={63} autoComplete="off" autoCapitalize="none" spellCheck={false}
        hint="3 to 63 lowercase letters, numbers and hyphens. You can make more buckets later." />
      <SelectField name="visibility" label="Who can read objects in it" defaultValue="private"
        hint="Private is the default: nothing is readable without a signed link or a key. Public read lets anyone fetch objects by URL, so use it for assets you already publish.">
        <option value="private">Private (recommended)</option>
        <option value="public_read">Public read</option>
      </SelectField>
      <FormMessage />
      <div><SubmitButton pendingLabel="Creating bucket">Create bucket and continue</SubmitButton></div>
    </ActionForm>
  )
}
