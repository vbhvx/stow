'use client'
import Link from 'next/link'
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/components/ui/menu'
import { logoutAction, setThemeAction } from '@/app/actions/shell'
import { initials } from '@/lib/utils'

export function UserMenu({ name, email, theme }: { name: string; email: string; theme: 'system' | 'light' | 'dark' }) {
  return (
    <Menu>
      <MenuTrigger asChild>
        <button type="button" aria-label="Account menu" className="grid size-10 place-items-center rounded-full border border-line-strong bg-surface text-xs font-semibold text-ink hover:bg-surface-2">{initials(name)}</button>
      </MenuTrigger>
      <MenuContent>
        <MenuLabel><span className="block font-medium text-ink">{name}</span><span className="block truncate">{email}</span></MenuLabel>
        <MenuSeparator />
        <MenuItem asChild><Link href="/app/settings/profile">Profile</Link></MenuItem>
        <MenuItem asChild><Link href="/app/settings/security">Security and sessions</Link></MenuItem>
        <MenuItem asChild><Link href="/app/settings/billing">Billing</Link></MenuItem>
        <MenuSeparator />
        <MenuLabel>Theme</MenuLabel>
        {(['system', 'light', 'dark'] as const).map((t) => (
          <MenuItem key={t} onSelect={() => { if (t === 'system') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t); void setThemeAction(t) }} className="capitalize">{t}{t === theme && <span className="ml-auto text-xs text-accent">Current</span>}</MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem asChild><form action={logoutAction}><button type="submit" className="w-full text-left">Log out</button></form></MenuItem>
      </MenuContent>
    </Menu>
  )
}
