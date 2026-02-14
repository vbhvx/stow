import { api } from '@/lib/api/handler'
import { linkDto } from '@/lib/api/dto'
import { listLinks } from '@/modules/links'

export const GET = api({}, async ({ ctx, req }) => ({ data: (await listLinks(ctx, { status: req.nextUrl.searchParams.get('status') === 'active' ? 'active' : 'all' })).map((l) => linkDto(l)) }))
