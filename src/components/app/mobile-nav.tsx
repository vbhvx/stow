'use client'
import { useState, type ReactNode } from 'react'
import * as D from '@radix-ui/react-dialog'

/** Sidebar becomes a sheet below 768 px. */
export function MobileNav({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <D.Trigger asChild>
        <button type="button" aria-label="Open navigation" className="grid size-10 place-items-center rounded-lg text-ink-2 hover:bg-surface-2 md:hidden">
          <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
      </D.Trigger>
      <D.Portal>
        <D.Overlay className="dlg-overlay fixed inset-0 z-50 bg-[color-mix(in_srgb,var(--ink)_45%,transparent)] md:hidden" />
        <D.Content onClick={(e) => { if ((e.target as HTMLElement).closest('a')) setOpen(false) }} className="fixed inset-y-0 left-0 z-50 w-80 max-w-[85vw] overflow-y-auto border-r border-line bg-bg p-4 md:hidden">
          <D.Title className="sr-only">Navigation</D.Title>
          <D.Description className="sr-only">Workspace navigation</D.Description>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}
