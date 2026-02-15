import { EndCta } from '@/components/marketing/end-cta'
import { DocsNav } from '@/components/docs/docs-nav'
import { DOC_GROUPS, docsIndex } from '@/lib/docs/pages'

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  const pages = docsIndex()
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-14 lg:pt-0">
      <aside aria-label="Documentation navigation" className="lg:self-start lg:pt-12">
        <DocsNav pages={pages} groups={[...DOC_GROUPS, 'Reference']} />
      </aside>
      <div className="min-w-0 pb-24 pt-8 lg:pt-14">
        {children}
        <EndCta inline />
      </div>
    </div>
  )
}
