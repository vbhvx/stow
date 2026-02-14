import { api } from '@/lib/api/handler'
import { getUsage, meters } from '@/modules/usage'

export const GET = api({}, async ({ ctx }) => {
  const u = await getUsage(ctx.workspaceId, ctx.plan, ctx.limitsOverride)
  return {
    plan: ctx.plan, period: u.period,
    meters: meters(u).map((m) => ({ metric: m.metric, used: m.used, limit: m.limit, state: m.state })),
    limits: { storage_bytes: u.limits.storageBytes, objects: u.limits.objects, egress_bytes: u.limits.egressBytes, api_calls: u.limits.apiCalls, max_object_bytes: u.limits.maxObjectBytes },
  }
})
