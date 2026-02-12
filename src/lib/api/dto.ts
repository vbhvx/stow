import type { BucketRow } from '@/modules/buckets'
import type { ObjectRow } from '@/modules/objects'
import type { LinkRow } from '@/modules/links'
import type { RuleRow } from '@/modules/lifecycle'
import type { KeyRow } from '@/modules/apikeys'
import type { AuditRow } from '@/modules/audit'
import type { EndpointRow } from '@/modules/webhooks'
import type { NotificationRow } from '@/modules/notifications'

/** Wire shapes. Snake case, ISO timestamps, byte counts as numbers. Internal storage keys never leave the server. */
export const bucketDto = (b: BucketRow) => ({
  id: b.id, name: b.slug, visibility: b.visibility, max_object_bytes: b.maxObjectBytes, allowed_mime: b.allowedMime, default_ttl_seconds: b.defaultTtlSeconds,
  object_count: b.objectCount, total_bytes: b.totalBytes, created_at: b.createdAt,
})

export const objectDto = (o: ObjectRow) => ({
  id: o.id, bucket_id: o.bucketId, bucket: o.bucketSlug, key: o.key, state: o.state, size_bytes: o.sizeBytes, content_type: o.contentType, sha256: o.sha256,
  access_mode: o.accessMode, metadata: o.metadata, tags: o.tags, expires_at: o.expiresAt, expiry_reason: o.expiryReason, reject_reason: o.rejectReason, cold: o.cold,
  created_at: o.createdAt, available_at: o.availableAt, deleted_at: o.deletedAt, purge_after: o.purgeAfter, last_accessed_at: o.lastAccessedAt, version: o.version, etag: `"${o.version}"`,
})

export const linkDto = (l: LinkRow, origin?: string) => ({
  id: l.id, object_id: l.objectId, key: l.objectKey, bucket: l.bucketSlug, label: l.label, status: l.status, expires_at: l.expiresAt, max_downloads: l.maxDownloads,
  download_count: l.downloadCount, disposition: l.disposition, ip_allow: l.ipAllow, revoked_at: l.revokedAt, created_at: l.createdAt, ...(origin ? { origin } : {}),
})

export const ruleDto = (r: RuleRow) => ({
  id: r.id, name: r.name, bucket_id: r.bucketId, bucket: r.bucketSlug, prefix: r.prefix, tag: r.tag, min_age_seconds: r.minAgeSeconds, since: r.since, action: r.action,
  enabled: r.enabled, last_run_at: r.lastRunAt, created_at: r.createdAt,
})

export const keyDto = (k: KeyRow) => ({
  id: k.id, name: k.name, prefix: k.prefix, permission: k.permission, bucket_ids: k.bucketIds, status: k.status, created_at: k.createdAt, last_used_at: k.lastUsedAt, expires_at: k.expiresAt,
})

export const auditDto = (a: AuditRow) => ({
  id: a.id, actor_type: a.actorType, actor_id: a.actorId, action: a.action, resource_type: a.resourceType, resource_id: a.resourceId, ip: a.ip, detail: a.detail, at: a.at,
})

export const endpointDto = (e: EndpointRow) => ({ id: e.id, url: e.url, events: e.events, enabled: e.enabled, created_at: e.createdAt })

export const notificationDto = (n: NotificationRow) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, read: n.read, created_at: n.createdAt })
