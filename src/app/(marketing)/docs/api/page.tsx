import type { Metadata } from 'next'
import { Badge } from '@/components/ui/badge'
import { CodeBlock, DocTable, Inline } from '@/components/docs/render'
import { API_ENDPOINTS } from '@/lib/docs/api-endpoints'

export const metadata: Metadata = { title: 'API reference', description: 'Every Stow endpoint under /api/v1 with its permission, success status and errors.' }

const TONE = { GET: 'neutral', POST: 'accent', PUT: 'warn', PATCH: 'warn', DELETE: 'deny' } as const

export default function ApiReference() {
  return (
    <article className="max-w-[48rem]">
      <h1 className="text-4xl font-semibold tracking-tight text-ink">API reference</h1>
      <p className="mt-3 text-lg text-ink-2">REST over JSON under <code className="font-mono text-base">/api/v1</code>. The same table is served as <a className="font-medium text-accent underline underline-offset-2" href="/api/v1/openapi.json">OpenAPI 3.1</a>.</p>
      <h2 id="conventions" className="mt-10 scroll-mt-24 text-2xl font-semibold text-ink">Conventions</h2>
      <div className="mt-4 grid gap-3 text-[15.5px] leading-7 text-ink-2">
        <p><Inline text="**Auth.** `Authorization: Bearer stw_live_<prefix>_<secret>`, or the console session cookie from the same origin." /></p>
        <p><Inline text="**Bodies.** JSON with snake_case fields; unknown fields are rejected with 422. Times are ISO 8601 UTC, sizes are bytes. Ids carry a prefix: `wsp_`, `bkt_`, `obj_`, `upl_`, `lnk_`, `key_`." /></p>
        <p><Inline text="**Lists.** `{ data: [...], next_cursor }`. Pagination is keyset: pass `cursor` back. `limit` is 1 to 1000 (default 100)." /></p>
        <p><Inline text="**Errors.** `application/problem+json` with a stable lower-case `code` and a `request_id`. A resource in another workspace is 404, never 403." /></p>
        <p><Inline text="**Limits.** `RateLimit-Limit`, `RateLimit-Remaining` and `Retry-After` on every response. Each call counts toward your monthly API quota." /></p>
      </div>
      <CodeBlock lang="bash" title="Example" code={`curl -s https://your-host/api/v1/buckets/my-first-bucket/objects?prefix=reports/ \\\n  -H "Authorization: Bearer $KEY"`} />
      <h2 id="endpoints" className="mt-12 scroll-mt-24 text-2xl font-semibold text-ink">Endpoints</h2>
      <DocTable head={['Endpoint', 'What it does', 'Needs', 'Success', 'Errors']} rows={API_ENDPOINTS.map((e) => [`\`${e.method} ${e.path}\``, e.summary, e.permission, e.success, e.errors || 'none'])} />
      <p className="mt-6 text-sm text-ink-2"><Badge tone={TONE.GET}>GET</Badge> <span className="ml-1">Signed links are redeemed outside this API at</span> <code className="font-mono text-xs">/dl/{'{token}'}</code>, <span>public buckets at</span> <code className="font-mono text-xs">/pub/{'{bucket}'}/{'{key}'}</code>.</p>
    </article>
  )
}
