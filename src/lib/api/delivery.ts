import type { OpenedObject } from '@/modules/objects'

/** Response headers for bytes that come from user content: never sniffed, never executed, never framed. */
export function contentHeaders(o: Pick<OpenedObject, 'object' | 'size' | 'start' | 'end' | 'partial'>, fileName: string, disposition: 'attachment' | 'inline'): Record<string, string> {
  const bytes = o.size === 0 ? 0 : o.end - o.start + 1
  const safe = fileName.replace(/[^\w.\- ]+/g, '_')
  const h: Record<string, string> = {
    'content-type': o.object.contentType,
    'content-length': String(bytes),
    'content-disposition': `${disposition}; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    'accept-ranges': 'bytes',
    etag: `"${o.object.sha256 ?? o.object.version}"`,
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; sandbox",
    'cross-origin-resource-policy': 'same-site',
    'cache-control': 'private, no-store',
  }
  if (o.partial) h['content-range'] = `bytes ${o.start}-${o.end}/${o.size}`
  return h
}
