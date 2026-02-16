import type { ReactNode } from 'react'
import { Mark } from '@/components/brand'
import { CopyButton } from '@/components/ui/copy-button'

/**
 * Shared by not-found, error and global-error. It uses plain anchors and no router hooks on purpose:
 * global-error renders without the root layout, and an error page must not depend on what just failed.
 */
export function ErrorScreen({ status, title, children, actions, reference }: {
  status: string
  title: string
  children: ReactNode
  actions: ReactNode
  reference?: string
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-6xl items-center px-4 sm:px-6">
          <a href="/" className="inline-flex items-center gap-2 font-semibold tracking-tight text-ink" aria-label="Stow home">
            <Mark className="text-accent" />
            <span className="text-[17px]">Stow</span>
          </a>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-16 sm:px-6 sm:py-24">
        <p className="tnum text-sm font-medium text-muted">{status}</p>
        <h1 className="mt-3 max-w-2xl text-4xl font-semibold leading-[1.05] tracking-[-0.03em] text-ink sm:text-5xl">{title}</h1>
        <div className="mt-5 max-w-xl text-lg text-ink-2">{children}</div>
        {reference && (
          <div className="mt-6 max-w-xl rounded-xl border border-line bg-surface p-4">
            <p className="text-[13px] text-muted">Error reference. Quote it if you contact us.</p>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
              <code className="break-all font-mono text-sm text-ink">{reference}</code>
              <CopyButton value={reference} label="Copy reference" />
            </div>
          </div>
        )}
        <div className="mt-8 flex flex-wrap gap-3">{actions}</div>
      </main>
    </div>
  )
}
