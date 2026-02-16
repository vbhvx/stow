import Link from 'next/link'
import { LinkButton } from '@/components/ui/button'
import { Wordmark } from '@/components/brand'
import { optionalAuth } from '@/lib/server/session'

const LINKS = [
  { href: '/explore', label: 'Explore' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/docs', label: 'Documentation' },
  { href: '/docs/api', label: 'API reference' },
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
]

export async function MarketingNav() {
  const auth = await optionalAuth()
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-[color-mix(in_srgb,var(--bg)_88%,transparent)] backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6">
        <Wordmark />
        <nav aria-label="Main" className="hidden items-center gap-0.5 lg:flex">
          {LINKS.map((l) => <Link key={l.href} href={l.href} className="rounded-lg px-3 py-2 text-sm text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink">{l.label}</Link>)}
        </nav>
        <div className="flex items-center gap-2">
          {auth ? (
            <LinkButton href="/app" size="sm">Open console</LinkButton>
          ) : (
            <>
              <LinkButton href="/login" variant="secondary" size="sm">Log in</LinkButton>
              <LinkButton href="/signup" size="sm">Sign up</LinkButton>
            </>
          )}
          {/* Below lg: a native disclosure keeps the menu keyboard- and screen-reader-complete with no script. */}
          <details className="group relative lg:hidden">
            <summary className="flex h-8 cursor-pointer list-none items-center rounded-lg border border-line-strong px-3 text-[13px] font-medium [&::-webkit-details-marker]:hidden">Menu</summary>
            <div className="absolute right-0 mt-2 grid w-64 gap-1 rounded-xl border border-line bg-surface p-2 shadow-lift">
              {LINKS.map((l) => <Link key={l.href} href={l.href} className="rounded-lg px-3 py-2.5 text-sm hover:bg-surface-2">{l.label}</Link>)}
            </div>
          </details>
        </div>
      </div>
    </header>
  )
}

export function MarketingFooter() {
  const cols = [
    { title: 'Product', links: [['Explore', '/explore'], ['Pricing', '/pricing'], ['Documentation', '/docs'], ['API reference', '/docs/api']] },
    { title: 'Company', links: [['About', '/about'], ['Contact', '/contact']] },
    { title: 'Account', links: [['Sign up', '/signup'], ['Log in', '/login'], ['Reset password', '/forgot-password']] },
  ] as const
  return (
    <footer className="border-t border-line">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="max-w-xs">
          <Wordmark />
          <p className="mt-3 text-sm text-ink-2">File and object storage with private buckets, expiring signed links and lifecycle rules.</p>
        </div>
        {cols.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <p className="text-sm font-semibold text-ink">{c.title}</p>
            <ul className="mt-3 grid gap-2">
              {c.links.map(([label, href]) => <li key={href}><Link href={href} className="text-sm text-ink-2 hover:text-ink">{label}</Link></li>)}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-line">
        <p className="mx-auto max-w-6xl px-4 py-5 text-[13px] text-muted sm:px-6">Stow is a reference build. Billing is simulated, email goes to a dev inbox and bytes live on local disk. No payments are taken.</p>
      </div>
    </footer>
  )
}
