import { api } from '@/lib/api/handler'
import { runRuleNow } from '@/modules/lifecycle'

export const POST = api({}, async ({ ctx, params }) => Response.json(await runRuleNow(ctx, params.id!), { status: 200 }))
