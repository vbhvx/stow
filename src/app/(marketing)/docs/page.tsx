import type { Metadata } from 'next'
import Link from 'next/link'
import { LinkButton } from '@/components/ui/button'
import { DOC_GROUPS, DOC_PAGES } from '@/lib/docs/pages'
import { API_ENDPOINTS } from '@/lib/docs/api-endpoints'

export const metadata: Metadata = { title: 'Documentation', description: 'Quick start, buckets and objects, uploads, access policies, signed URLs, lifecycle rules, webhooks and the API reference.' }

export default function DocsHome() {
  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl font-semibold tracking-tight text-ink sm:text-5xl">Documentation</h1>
      <p className="mt-4 max-w-xl text-lg text-ink-2">How buckets, uploads, access rules, signed links and lifecycle rules work, and how to call them from your own code.</p>
      <div className="mt-7 flex flex-wrap gap-3"><LinkButton href="/docs/quick-start">Quick start</LinkButton><LinkButton href="/docs/api" variant="secondary">API reference</LinkButton></div>
      <div className="mt-14 grid gap-12">
        {DOC_GROUPS.map((g) => (
          <section key={g} aria-labelledby={`g-${g}`}>
            <h2 id={`g-${g}`} className="text-xl font-semibold text-ink">{g}</h2>
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {DOC_PAGES.filter((p) => p.group === g).map((p) => (
                <li key={p.slug}><Link href={`/docs/${p.slug}`} className="grid gap-1 py-4 hover:bg-surface-2/60 sm:grid-cols-[14rem_1fr] sm:gap-6 sm:px-2"><span className="font-medium text-ink">{p.title}</span><span className="text-sm text-ink-2">{p.summary}</span></Link></li>
              ))}
            </ul>
          </section>
        ))}
        <section aria-labelledby="g-ref">
          <h2 id="g-ref" className="text-xl font-semibold text-ink">Reference</h2>
          <ul className="mt-4 divide-y divide-line border-y border-line"><li><Link href="/docs/api" className="grid gap-1 py-4 hover:bg-surface-2/60 sm:grid-cols-[14rem_1fr] sm:gap-6 sm:px-2"><span className="font-medium text-ink">API reference</span><span className="text-sm text-ink-2">{API_ENDPOINTS.length} endpoints under /api/v1, with permissions and errors.</span></Link></li></ul>
        </section>
      </div>
      <p className="mt-14 text-sm text-ink-2">Something missing or wrong? Say so on the <Link className="font-medium text-accent underline" href="/contact">contact page</Link>.</p>
    </div>
  )
}
