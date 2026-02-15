'use client'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { TabNav } from '@/components/ui/tabs'

export function SettingsTabs({ tabs, children }: { tabs: { key: string; label: string; href: string }[]; children: ReactNode }) {
  const path = usePathname()
  const current = tabs.find((t) => path.startsWith(t.href))?.key ?? tabs[0]!.key
  return (
    <>
      <TabNav items={tabs} current={current} />
      {children}
    </>
  )
}
