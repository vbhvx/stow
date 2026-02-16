import { LinkButton } from '@/components/ui/button'

/**
 * The closing block of every public page. `inline` sits inside a content column (docs); the default is a full-width band.
 * Billing copy stays honest: the free plan has no card, and billing is simulated.
 */
export function EndCta({ title = 'Make a bucket and try it yourself.', text = 'Sign-up takes an email and a password. You start on the Free plan, and billing is simulated.', inline = false }: { title?: string; text?: string; inline?: boolean }) {
  if (inline) {
    return (
      <section aria-labelledby="end-cta-h" className="mt-16 max-w-[44rem] rounded-xl border border-line bg-surface-2/60 p-6 sm:p-8">
        <h2 id="end-cta-h" className="text-2xl font-semibold tracking-tight text-ink">{title}</h2>
        <p className="mt-2 text-ink-2">{text}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <LinkButton href="/signup">Sign up</LinkButton>
          <LinkButton href="/login" variant="secondary">Log in</LinkButton>
        </div>
      </section>
    )
  }
  return (
    <section aria-labelledby="end-cta-h" className="border-t border-line bg-accent text-accent-ink">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-4 py-14 sm:px-6">
        <div className="max-w-xl">
          <h2 id="end-cta-h" className="text-3xl font-semibold tracking-tight">{title}</h2>
          <p className="mt-3 text-[color-mix(in_srgb,var(--accent-ink)_80%,transparent)]">{text}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <LinkButton href="/signup" size="lg" variant="secondary">Sign up</LinkButton>
          <LinkButton href="/login" size="lg" variant="ghost" className="text-accent-ink hover:bg-white/10 hover:text-accent-ink">Log in</LinkButton>
        </div>
      </div>
    </section>
  )
}
