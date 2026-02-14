import { api } from '@/lib/api/handler'
import { auditDto } from '@/lib/api/dto'
import { need } from '@/modules/workspaces/guard'
import { listAudit } from '@/modules/audit'

export const GET = api({}, async ({ ctx, req }) => {
  need(ctx, 'audit.read')
  const q = req.nextUrl.searchParams
  const r = await listAudit(ctx.workspaceId, { action: q.get('action') ?? undefined, resourceId: q.get('resource_id') ?? undefined, ip: q.get('ip') ?? undefined, before: q.get('cursor') ?? undefined, limit: q.get('limit') ? Number(q.get('limit')) : undefined })
  return { data: r.rows.map(auditDto), next_cursor: r.next }
})
