'use client'
import { openPalette } from './command-palette'

export function SearchButton() {
  return (
    <button type="button" onClick={openPalette} aria-label="Search objects and pages" aria-keyshortcuts="Control+K Meta+K"
      className="flex h-10 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-ink">
      <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></svg>
      <span className="hidden sm:inline">Search</span>
      <kbd className="hidden rounded border border-line bg-bg px-1.5 py-0.5 font-sans text-[11px] sm:inline">Ctrl K</kbd>
    </button>
  )
}
