import { api } from '@/lib/api/handler'
import { objectDto } from '@/lib/api/dto'
import { DomainError } from '@/lib/errors'
import { listObjects, type ObjectState } from '@/modules/objects'
import { uploadDirect } from '@/modules/objects/uploads'

export const GET = api({}, async ({ ctx, params, req }) => {
  const q = req.nextUrl.searchParams
  const delimiter = q.has('delimiter') ? q.get('delimiter') || null : undefined
  const meta: Record<string, string> = {}
  for (const [k, v] of q) if (k.startsWith('metadata.')) meta[k.slice(9)] = v
  const r = await listObjects(ctx, params.id!, {
    prefix: q.get('prefix') ?? undefined, delimiter, cursor: q.get('cursor') ?? undefined, limit: q.get('limit') ? Number(q.get('limit')) : undefined,
    q: q.get('q') ?? undefined, tag: q.get('tag') ?? undefined, state: (q.get('state') as ObjectState | null) ?? undefined,
    minSize: q.get('min_size') ? Number(q.get('min_size')) : undefined, createdAfter: q.get('created_after') ?? undefined, metadata: Object.keys(meta).length ? meta : undefined,
  })
  return { data: r.objects.map(objectDto), common_prefixes: r.folders.map((f) => ({ prefix: f.prefix, object_count: f.objectCount, total_bytes: f.totalBytes })), next_cursor: r.nextCursor }
})

/** Small uploads through the API: multipart/form-data with `file` and optional `key`, `metadata` (JSON) and `tags` (comma separated). Up to 4 MB. */
export const POST = api({ limit: 'upload' }, async ({ ctx, params, req }) => {
  const ct = req.headers.get('content-type') ?? ''
  if (!ct.startsWith('multipart/form-data')) throw new DomainError('VALIDATION', 'Send multipart/form-data with a file field.')
  const len = Number(req.headers.get('content-length') ?? 0)
  if (len > 4 * 1024 * 1024 + 4096) throw new DomainError('TOO_LARGE', 'This endpoint accepts up to 4 MB. Use the uploads API for larger files.', { maxBytes: 4 * 1024 * 1024 })
  const fd = await req.formData()
  const file = fd.get('file')
  if (!(file instanceof File)) throw new DomainError('VALIDATION', 'Add a file field.', { field: 'file' })
  if (file.size > 4 * 1024 * 1024) throw new DomainError('TOO_LARGE', 'This endpoint accepts up to 4 MB.', { maxBytes: 4 * 1024 * 1024 })
  let metadata: unknown
  const m = fd.get('metadata')
  if (typeof m === 'string' && m) { try { metadata = JSON.parse(m) } catch { throw new DomainError('VALIDATION', 'metadata must be JSON.', { field: 'metadata' }) } }
  const tags = typeof fd.get('tags') === 'string' && fd.get('tags') ? String(fd.get('tags')).split(',') : undefined
  const o = await uploadDirect(ctx, params.id!, {
    key: String(fd.get('key') || file.name), contentType: String(fd.get('content_type') || file.type || 'application/octet-stream'), data: new Uint8Array(await file.arrayBuffer()),
    sha256: (fd.get('sha256') as string | null) || undefined, metadata, tags,
  })
  return Response.json(objectDto(o), { status: 201 })
})
