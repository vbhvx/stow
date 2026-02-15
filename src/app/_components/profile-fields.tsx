'use client'
import { useEffect, useMemo, useState } from 'react'
import { SelectField, TextField } from '@/components/ui/form'
import { JOB_ROLES } from '@/app/_lib/onboarding'

export const LOCALES: [string, string][] = [
  ['en', 'English'], ['en-GB', 'English (UK)'], ['de', 'Deutsch'], ['fr', 'Francais'], ['es', 'Espanol'], ['pt-BR', 'Portugues (Brasil)'], ['ja', 'Japanese'],
]

export function TimezoneField({ defaultValue, detect }: { defaultValue: string; detect?: boolean }) {
  const [value, setValue] = useState(defaultValue)
  const zones = useMemo(() => {
    const z: string[] = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []
    const all = new Set(['UTC', ...z, defaultValue])
    return [...all]
  }, [defaultValue])
  useEffect(() => {
    if (!detect) return
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (tz) { setValue(tz) }
  }, [detect])
  const options = zones.includes(value) ? zones : [value, ...zones]
  return (
    <SelectField name="timezone" label="Time zone" value={value} onChange={(e) => setValue(e.target.value)} hint={detect ? 'Filled in from your device. Change it if it is wrong.' : 'Dates in your own views use this zone.'}>
      {options.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
    </SelectField>
  )
}

/** Name, company and role, then time zone and language. Company and role show only when `work` is given. */
export function ProfileFields({ displayName, timezone, locale, detect, work }: {
  displayName: string; timezone: string; locale: string; detect?: boolean; work?: { company?: string; jobRole?: string }
}) {
  return (
    <>
      <TextField name="displayName" label="Your name" defaultValue={displayName} required maxLength={80} autoComplete="name" />
      {work && (
        <>
          <TextField name="company" label="Organization" optional defaultValue={work.company ?? ''} maxLength={80} autoComplete="organization" hint="Your company or team. This is not a workspace." />
          <SelectField name="jobRole" label="Your role" optional defaultValue={work.jobRole ?? ''} hint="Your role in the company.">
            <option value="">Not set</option>
            {JOB_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </SelectField>
        </>
      )}
      <TimezoneField defaultValue={timezone} detect={detect} />
      <SelectField name="locale" label="Language" defaultValue={locale} hint="Saved to your profile.">
        {LOCALES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        {!LOCALES.some(([v]) => v === locale) && <option value={locale}>{locale}</option>}
      </SelectField>
    </>
  )
}
