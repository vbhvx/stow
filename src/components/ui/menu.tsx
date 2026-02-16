'use client'
import * as M from '@radix-ui/react-dropdown-menu'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

export const Menu = M.Root
export const MenuTrigger = M.Trigger
export const MenuSeparator = () => <M.Separator className="my-1 h-px bg-line" />
export const MenuLabel = ({ children }: { children: ReactNode }) => <M.Label className="px-2.5 py-1.5 text-xs text-muted">{children}</M.Label>

export function MenuContent({ className, align = 'end', ...p }: ComponentProps<typeof M.Content>) {
  return (
    <M.Portal>
      <M.Content align={align} sideOffset={6} className={cn('rise z-50 min-w-56 rounded-xl border border-line bg-surface p-1.5 shadow-lift', className)} {...p} />
    </M.Portal>
  )
}

export const MenuItem = ({ className, danger, ...p }: ComponentProps<typeof M.Item> & { danger?: boolean }) => (
  <M.Item className={cn('flex cursor-default select-none items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-surface-2 data-[disabled]:opacity-50', danger ? 'text-deny' : 'text-ink', className)} {...p} />
)
