import { api } from '@/lib/api/handler'
import { dryRun } from '@/modules/lifecycle'

export const POST = api({}, async ({ ctx, params }) => {
  const p = await dryRun(ctx, { ruleId: params.id! })
  return Response.json({ matched: p.matched, matched_bytes: p.matchedBytes, sample: p.sample.map((s) => ({ id: s.id, key: s.key, size_bytes: s.sizeBytes })) }, { status: 200 })
})
