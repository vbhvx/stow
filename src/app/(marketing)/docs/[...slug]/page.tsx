import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { DocBlocks, headingsOf } from '@/components/docs/render'
import { DOC_BY_SLUG, DOC_PAGES } from '@/lib/docs/pages'

type Params = { slug: string[] }

export const dynamicParams = false
export const generateStaticParams = () => DOC_PAGES.map((p) => ({ slug: p.slug.split('/') }))

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const page = DOC_BY_SLUG.get((await params).slug.join('/'))
  return page ? { title: page.title, description: page.summary } : {}
}

export default async function DocPageRoute({ params }: { params: Promise<Params> }) {
  const slug = (await params).slug.join('/')
  const page = DOC_BY_SLUG.get(slug)
  if (!page) notFound()
  const heads = headingsOf(page.blocks).filter((h) => h.level === 2)
  const i = DOC_PAGES.indexOf(page)
  const prev = DOC_PAGES[i - 1]
  const next = DOC_PAGES[i + 1]

  return (
    <article className="xl:grid xl:grid-cols-[minmax(0,1fr)_13rem] xl:gap-12">
      <div className="min-w-0">
        <p className="text-sm text-muted"><Link href="/docs" className="hover:text-ink hover:underline">Docs</Link> / {page.group}</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight text-ink">{page.title}</h1>
        <p className="mt-3 max-w-[44rem] text-lg text-ink-2">{page.summary}</p>
        <div className="mt-8"><DocBlocks blocks={page.blocks} /></div>

        <nav aria-label="Previous and next pages" className="mt-16 flex max-w-[44rem] flex-wrap justify-between gap-4 border-t border-line pt-6 text-sm">
          {prev ? <Link href={`/docs/${prev.slug}`} className="text-ink-2 hover:text-ink"><span className="block text-[13px] text-muted">Previous</span>{prev.title}</Link> : <span />}
          {next ? <Link href={`/docs/${next.slug}`} className="text-right text-ink-2 hover:text-ink"><span className="block text-[13px] text-muted">Next</span>{next.title}</Link> : <Link href="/docs/api" className="text-right text-ink-2 hover:text-ink"><span className="block text-[13px] text-muted">Next</span>API reference</Link>}
        </nav>
      </div>

      {heads.length > 1 && (
        <nav aria-label="On this page" className="hidden xl:sticky xl:top-24 xl:block xl:self-start">
          <p className="mb-2 text-[13px] font-semibold text-ink">On this page</p>
          <ul className="grid gap-1.5 border-l border-line pl-3">
            {heads.map((h) => <li key={h.id}><a href={`#${h.id}`} className="text-[13px] text-ink-2 hover:text-ink">{h.text}</a></li>)}
          </ul>
        </nav>
      )}
    </article>
  )
}
