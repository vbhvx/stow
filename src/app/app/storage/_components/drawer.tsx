'use client'
import { useRouter } from 'next/navigation'
import * as D from '@radix-ui/react-dialog'
import type { ReactNode } from 'react'

/** Side sheet for one object. Closing returns to the listing and keeps the folder and search. Full-screen below 640 px. */
export function Drawer({ title, closeHref, children }: { title: string; closeHref: string; children: ReactNode }) {
  const router = useRouter()
  return (
    <D.Root open onOpenChange={(o) => { if (!o) router.push(closeHref, { scroll: false }) }}>
      <D.Portal>
        <D.Overlay className="dlg-overlay fixed inset-0 z-40 bg-[color-mix(in_srgb,var(--ink)_35%,transparent)]" />
        <D.Content className="rise fixed inset-y-0 right-0 z-50 flex w-full flex-col overflow-hidden border-l border-line bg-bg shadow-lift sm:max-w-xl">
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <D.Title className="break-all text-base font-semibold text-ink">{title}</D.Title>
              <D.Description className="sr-only">Object details: metadata, policy, links and activity.</D.Description>
            </div>
            <D.Close className="shrink-0 rounded-lg px-3 py-1.5 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink">Close</D.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}
