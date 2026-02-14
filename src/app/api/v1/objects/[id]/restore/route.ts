import { api } from '@/lib/api/handler'
import { objectDto } from '@/lib/api/dto'
import { restoreObject } from '@/modules/objects'

export const POST = api({}, async ({ ctx, params }) => Response.json(objectDto(await restoreObject(ctx, params.id!))))
