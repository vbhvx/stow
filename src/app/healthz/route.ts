export const dynamic = 'force-dynamic'

/** Liveness: the process is up. No dependencies are touched. */
export function GET() {
  return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } })
}
