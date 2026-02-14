import { api } from '@/lib/api/handler'
import { objectDto } from '@/lib/api/dto'
import { searchObjects } from '@/modules/objects'

export const GET = api({}, async ({ ctx, req }) => ({ data: (await searchObjects(ctx, req.nextUrl.searchParams.get('q') ?? '')).map(objectDto) }))
