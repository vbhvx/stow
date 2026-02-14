import { NextResponse } from 'next/server'
import { API_ENDPOINTS } from '@/lib/docs/api-endpoints'

export const dynamic = 'force-static'

/** A small OpenAPI 3.1 description generated from the same table that renders the API reference. */
export function GET() {
  const paths: Record<string, Record<string, unknown>> = {}
  for (const e of API_ENDPOINTS) {
    const p = e.path.split('?')[0]!
    paths[p] ??= {}
    paths[p]![e.method.toLowerCase()] = {
      summary: e.summary, 'x-permission': e.permission,
      security: e.permission === 'none' ? [] : [{ bearer: [] }, { session: [] }],
      responses: { [e.success.split(' ')[0]!]: { description: 'Success' }, default: { description: 'Problem details (RFC 9457)', content: { 'application/problem+json': {} } } },
    }
  }
  return NextResponse.json({
    openapi: '3.1.0', info: { title: 'Stow API', version: 'v1', description: 'Bucket, object, link, lifecycle and webhook API.' }, servers: [{ url: '/api/v1' }], paths,
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', description: 'stw_live_<prefix>_<secret>' }, session: { type: 'apiKey', in: 'cookie', name: 'stow_session' } } },
  })
}
