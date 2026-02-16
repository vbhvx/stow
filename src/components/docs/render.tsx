import Link from 'next/link'
import type { ReactNode } from 'react'
import { CopyButton } from '@/components/ui/copy-button'
import { cn } from '@/lib/utils'
import { slugify, type DocBlock } from '@/lib/docs/types'

// A deliberately tiny renderer: typed blocks in, React elements out. No HTML is ever parsed or injected.

const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g
const SAFE_HREF = /^(\/|#|https:\/\/)/

export function Inline({ text }: { text: string }) {
  const parts = text.split(INLINE).filter(Boolean)
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith('`') && part.endsWith('`')) {
          return <code key={i} className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[0.86em] text-ink">{part.slice(1, -1)}</code>
        }
        if (part.startsWith('**') && part.endsWith('**')) return <strong key={i} className="font-semibold text-ink">{part.slice(2, -2)}</strong>
        const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part)
        if (link && SAFE_HREF.test(link[2]!)) {
          const external = link[2]!.startsWith('https://')
          return external
            ? <a key={i} href={link[2]} className="font-medium text-accent underline underline-offset-2" rel="noreferrer">{link[1]}</a>
            : <Link key={i} href={link[2]!} className="font-medium text-accent underline underline-offset-2">{link[1]}</Link>
        }
        return <span key={i}>{part}</span>
      })}
    </>
  )
}

export function CodeBlock({ code, title, lang }: { code: string; title?: string; lang?: string }) {
  return (
    <figure className="my-5">
      {title && <figcaption className="mb-1.5 text-[13px] text-muted">{title}</figcaption>}
      <div className="relative">
        <pre tabIndex={0} aria-label={title ?? (lang ? `${lang} example` : 'Code example')} className="overflow-x-auto rounded-xl bg-ink p-5 pr-24 font-mono text-[13px] leading-relaxed text-bg">{code}</pre>
        <div className="absolute right-2 top-2"><CopyButton value={code} /></div>
      </div>
    </figure>
  )
}

export function DocTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="my-5 overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full min-w-[30rem] text-left text-sm">
        <thead className="border-b border-line text-muted">
          <tr>{head.map((h) => <th key={h} scope="col" className="px-4 py-2.5 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r, i) => (
            <tr key={i} className="align-top">
              {r.map((c, j) => (j === 0
                ? <th key={j} scope="row" className="px-4 py-2.5 text-left font-medium text-ink"><Inline text={c} /></th>
                : <td key={j} className="px-4 py-2.5 text-ink-2"><Inline text={c} /></td>))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Callout({ tone = 'note', title, text }: { tone?: 'note' | 'warn'; title?: string; text: string }) {
  return (
    <div role="note" className={cn('my-5 rounded-xl border px-4 py-3 text-sm', tone === 'warn' ? 'border-transparent bg-warn-soft' : 'border-line bg-surface-2')}>
      {title && <p className="font-semibold text-ink">{title}</p>}
      <p className="text-ink-2"><Inline text={text} /></p>
    </div>
  )
}

export function headingsOf(blocks: DocBlock[]) {
  return blocks.flatMap((b) => (b.type === 'h2' || b.type === 'h3' ? [{ level: b.type === 'h2' ? 2 : 3, text: b.text, id: slugify(b.text) }] : []))
}

export function DocBlocks({ blocks }: { blocks: DocBlock[] }): ReactNode {
  return (
    <div className="max-w-[44rem] text-[15.5px] leading-7 text-ink-2">
      {blocks.map((b, i) => {
        switch (b.type) {
          case 'h2':
            return <h2 key={i} id={slugify(b.text)} className="mt-12 scroll-mt-24 text-2xl font-semibold tracking-tight text-ink first:mt-0">{b.text}</h2>
          case 'h3':
            return <h3 key={i} id={slugify(b.text)} className="mt-8 scroll-mt-24 text-lg font-semibold text-ink">{b.text}</h3>
          case 'p':
            return <p key={i} className="mt-4"><Inline text={b.text} /></p>
          case 'ul':
            return <ul key={i} className="mt-4 list-disc space-y-2 pl-5 marker:text-muted">{b.items.map((t, j) => <li key={j}><Inline text={t} /></li>)}</ul>
          case 'ol':
            return <ol key={i} className="mt-4 list-decimal space-y-2 pl-5 marker:text-muted">{b.items.map((t, j) => <li key={j}><Inline text={t} /></li>)}</ol>
          case 'code':
            return <CodeBlock key={i} code={b.code} lang={b.lang} title={b.title} />
          case 'table':
            return <DocTable key={i} head={b.head} rows={b.rows} />
          case 'callout':
            return <Callout key={i} tone={b.tone} title={b.title} text={b.text} />
        }
      })}
    </div>
  )
}
