// Documentation content is plain typed data. A tiny renderer (src/components/docs/render.tsx) turns it into elements.
// Inline text supports three marks only: `code`, **strong** and [label](href). Nothing is ever parsed as HTML.

export type DocBlock =
  | { type: 'h2'; text: string }
  | { type: 'h3'; text: string }
  | { type: 'p'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'code'; code: string; lang?: 'bash' | 'json' | 'http' | 'ts' | 'sql' | 'text'; title?: string }
  | { type: 'table'; head: string[]; rows: string[][] }
  | { type: 'callout'; tone?: 'note' | 'warn'; title?: string; text: string }

export interface DocPage {
  slug: string
  title: string
  group: 'Start' | 'Concepts' | 'Guides'
  summary: string
  blocks: DocBlock[]
}

export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
