'use client'
import { useId, useState } from 'react'
import { Checkbox, SelectField } from '@/components/ui/form'
import { USE_CASES } from '@/app/_lib/onboarding'
import { cn } from '@/lib/utils'
import { setThemeAction } from '@/app/actions/shell'

type Theme = 'system' | 'light' | 'dark'

/** Radio group. Picking a theme applies it at once, without waiting for the form to be saved. */
export function ThemePicker({ defaultValue }: { defaultValue: Theme }) {
  const [theme, setTheme] = useState<Theme>(defaultValue)
  const name = useId()
  const pick = (t: Theme) => {
    setTheme(t)
    if (t === 'system') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.setAttribute('data-theme', t)
    void setThemeAction(t)
  }
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-ink">Theme</legend>
      <div className="flex flex-wrap gap-2">
        {(['system', 'light', 'dark'] as const).map((t) => (
          <label key={t} className={cn('flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-4 text-sm has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2', theme === t ? 'border-accent bg-accent-soft font-medium text-accent' : 'border-line-strong text-ink-2 hover:bg-surface-2')}>
            <input type="radio" name={`${name}-theme`} value={t} checked={theme === t} onChange={() => pick(t)} className="sr-only" />
            <span className="capitalize">{t === 'system' ? 'Match my device' : t}</span>
          </label>
        ))}
      </div>
      <input type="hidden" name="theme" value={theme} />
    </fieldset>
  )
}

export function NotificationFields({ product, usageAlerts }: { product: boolean; usageAlerts: boolean }) {
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1 text-sm font-medium text-ink">Email me about</legend>
      <Checkbox name="n_account" label="Account and security" hint="Sign-in codes, password changes and other messages about your account. Always on." defaultChecked disabled />
      <Checkbox name="n_product" label="Product updates" hint="News about changes to Stow." defaultChecked={product} />
      <Checkbox name="n_usage" label="Usage alerts" hint="When a workspace nears or reaches a plan quota." defaultChecked={usageAlerts} />
    </fieldset>
  )
}

export function UseCaseField({ defaultValue }: { defaultValue?: string }) {
  return (
    <SelectField name="useCase" label="What will you store?" optional defaultValue={defaultValue ?? ''} hint="It only changes the sample names we suggest.">
      <option value="">Not set</option>
      {USE_CASES.map((t) => <option key={t.key} value={t.key}>{t.label}: {t.hint}</option>)}
    </SelectField>
  )
}
