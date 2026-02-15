import Link from 'next/link'
import { notFound } from 'next/navigation'
import { buttonClass } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { DescriptionList, EmptyState, Notice, PageHeader, SectionTitle } from '@/components/ui/surface'
import { StatusBadge } from '@/components/ui/badge'
import { TabNav } from '@/components/ui/tabs'
import { UploadDropzone } from '@/components/app/upload-tray'
import { DomainError } from '@/lib/errors'
import { formatDateTime, timeAgo } from '@/lib/utils'
import { requireWorkspace } from '@/lib/server/session'
import { getBucket } from '@/modules/buckets'
import { listObjects, getObject, type ObjectRow } from '@/modules/objects'
import { listBucketRules, getObjectPolicy } from '@/modules/policies'
import { listLinks, listAccessEvents } from '@/modules/links'
import { listAudit } from '@/modules/audit'
import { formatBytes } from '@/modules/plans'
import { can, principalId, type Ctx } from '@/modules/workspaces/rbac'
import { auditLabel } from '@/app/_lib/labels'
import { Drawer } from './drawer'
import { ObjectTable } from './object-table'
import { AccessModeForm, AddBucketRuleForm, AddObjectRuleForm, BucketSettingsForm, CreateLinkForm, DeleteBucketButton, DeleteObjectButton, MetadataForm, RemoveBucketRule, RemoveObjectRule, RestoreButton, RevokeLinkButton } from './object-forms'
import { NewFolder } from './new-folder'
import { LinkCopy } from './link-copy'

export interface ExplorerSearch { q?: string; tag?: string; cursor?: string; obj?: string; tab?: string; panel?: string; state?: string }

const enc = (prefix: string) => prefix.split('/').filter(Boolean).map(encodeURIComponent).join('/')
const hrefFor = (bucket: string, prefix: string, extra: Record<string, string | undefined> = {}) => {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v)
  const s = q.toString()
  return `/app/storage/${bucket}${prefix ? `/${enc(prefix)}` : ''}${s ? `?${s}` : ''}`
}

export async function Explorer({ bucketSlug, prefixParts, search }: { bucketSlug: string; prefixParts: string[]; search: ExplorerSearch }) {
  const path = `/app/storage/${bucketSlug}${prefixParts.length ? '/' + prefixParts.join('/') : ''}`
  const { ctx } = await requireWorkspace(path, 'bucket.read')
  let bucket
  try { bucket = await getBucket(ctx, bucketSlug) } catch (e) { if (e instanceof DomainError && e.code === 'NOT_FOUND') notFound(); throw e }
  const prefix = prefixParts.length ? prefixParts.map(decodeURIComponent).join('/') + '/' : ''
  const searching = !!(search.q || search.tag)
  const list = await listObjects(ctx, bucket.slug, { prefix: searching ? '' : prefix, q: search.q || undefined, tag: search.tag || undefined, cursor: search.cursor, limit: 100, state: (search.state as never) || undefined })
  const canWrite = can(ctx, 'object.write')
  const keepQuery = { q: search.q, tag: search.tag }

  const crumbs = [{ label: bucket.slug, href: hrefFor(bucket.slug, '') }, ...prefix.split('/').filter(Boolean).map((p, i, a) => ({ label: p, href: hrefFor(bucket.slug, a.slice(0, i + 1).join('/') + '/') }))]

  return (
    <>
      <PageHeader title={bucket.slug} description={<span className="flex flex-wrap items-center gap-2"><Badge tone={bucket.visibility === 'private' ? 'neutral' : 'warn'}>{bucket.visibility === 'private' ? 'Private' : 'Public read'}</Badge><span className="tnum">{bucket.objectCount} objects, {formatBytes(bucket.totalBytes)}</span></span>}
        actions={<>
          <Link href={hrefFor(bucket.slug, prefix, { ...keepQuery, panel: search.panel === 'settings' ? undefined : 'settings' })} className={buttonClass('secondary', 'md')}>{search.panel === 'settings' ? 'Hide bucket settings' : 'Bucket settings'}</Link>
          {canWrite && <NewFolder bucket={bucket.slug} base={prefix} />}
        </>} />

      <nav aria-label="Folder path" className="mb-4 flex flex-wrap items-center gap-1.5 text-sm">
        {crumbs.map((c, i) => (
          <span key={c.href} className="flex items-center gap-1.5">
            {i > 0 && <span aria-hidden className="text-muted">/</span>}
            {i === crumbs.length - 1 && !searching ? <span aria-current="page" className="font-medium text-ink">{c.label}</span> : <Link href={c.href} className="text-ink-2 underline-offset-2 hover:text-ink hover:underline">{c.label}</Link>}
          </span>
        ))}
      </nav>

      {search.panel === 'settings' && <BucketSettings ctx={ctx} bucketId={bucket.id} />}

      {canWrite && <div className="mb-5"><UploadDropzone bucket={bucket.slug} prefix={prefix} compact /></div>}

      <form role="search" className="mb-5 flex flex-wrap items-end gap-3" action={hrefFor(bucket.slug, prefix)}>
        <label className="grid gap-1 text-sm font-medium text-ink">Search names and metadata<input name="q" defaultValue={search.q} placeholder="invoice, customer=initech" className="h-10 w-64 max-w-full rounded-lg border border-line-strong bg-surface px-3 text-sm font-normal" /></label>
        <label className="grid gap-1 text-sm font-medium text-ink">Tag<input name="tag" defaultValue={search.tag} className="h-10 w-36 rounded-lg border border-line-strong bg-surface px-3 text-sm font-normal" /></label>
        <button className={buttonClass('secondary', 'md')} type="submit">Search</button>
        {searching && <Link href={hrefFor(bucket.slug, prefix)} className="pb-2 text-sm underline underline-offset-2">Clear search</Link>}
      </form>

      {list.folders.length === 0 && list.objects.length === 0 ? (
        searching ? <EmptyState title="Nothing matches" description="Try a shorter name, or clear the filters." /> : <EmptyState title={prefix ? 'This folder is empty' : 'This bucket is empty'} description="Drop files above. Folders are made from the slashes in object names, so uploading to a new folder creates it." />
      ) : (
        <>
          <p className="sr-only" aria-live="polite">{list.objects.length} objects and {list.folders.length} folders listed.</p>
          <ObjectTable canDelete={can(ctx, 'object.delete')}
            folders={list.folders.map((f) => ({ name: f.name, href: hrefFor(bucket.slug, f.prefix), objectCount: f.objectCount, totalBytes: f.totalBytes }))}
            objects={list.objects.map((o) => ({ id: o.id, name: searching ? o.key : o.key.slice(prefix.length), key: o.key, state: o.state, sizeBytes: o.sizeBytes, contentType: o.contentType, createdAt: o.createdAt.toISOString(), expiresAt: o.expiresAt?.toISOString() ?? null, cold: o.cold, selected: search.obj === o.id, href: hrefFor(bucket.slug, prefix, { ...keepQuery, obj: o.id }) }))} />
          {list.nextCursor && <div className="mt-4"><Link href={hrefFor(bucket.slug, prefix, { ...keepQuery, cursor: list.nextCursor })} className={buttonClass('secondary', 'md')}>Load the next 100</Link></div>}
        </>
      )}

      {search.obj && <ObjectDrawerView ctx={ctx} objectId={search.obj} tab={search.tab} closeHref={hrefFor(bucket.slug, prefix, keepQuery)} baseHref={(extra) => hrefFor(bucket.slug, prefix, { ...keepQuery, obj: search.obj, ...extra })} />}
    </>
  )
}

async function BucketSettings({ ctx, bucketId }: { ctx: Ctx; bucketId: string }) {
  const b = await getBucket(ctx, bucketId)
  const rules = await listBucketRules(ctx, bucketId).catch(() => [])
  const manage = can(ctx, 'bucket.manage')
  return (
    <section aria-labelledby="bs-h" className="mb-8 grid gap-8 rounded-xl border border-line bg-surface p-5">
      <div>
        <h2 id="bs-h" className="text-base font-semibold text-ink">Bucket settings</h2>
        {manage ? <div className="mt-4"><BucketSettingsForm id={b.id} defaults={{ visibility: b.visibility, mime: b.allowedMime.join(', '), maxMb: b.maxObjectBytes ? String(b.maxObjectBytes / 1024 / 1024) : '', ttlDays: b.defaultTtlSeconds ? String(b.defaultTtlSeconds / 86400) : '' }} /></div>
          : <p className="mt-2 text-sm text-ink-2">Only admins can change these settings.</p>}
        {b.visibility === 'public_read' && <p className="mt-3 text-sm text-ink-2">Public objects are served at <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs">/pub/{b.id}/&lt;key&gt;</code>, from a sandboxed response that never runs scripts.</p>}
      </div>
      <div>
        <SectionTitle title="Access rules" description="Rules for the whole bucket or one prefix. A deny always wins; anything not allowed is denied." />
        {rules.length === 0 ? <p className="mb-4 text-sm text-ink-2">No extra rules. Roles decide: viewers read, members read and write, admins manage.</p> : (
          <ul className="mb-4 divide-y divide-line rounded-lg border border-line">
            {rules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <span><Badge tone={r.effect === 'deny' ? 'deny' : 'ok'}>{r.effect === 'deny' ? 'Deny' : 'Allow'}</Badge> <span className="ml-1">{r.actions.join(', ')}</span> for <span className="font-medium">{r.principalType === 'any' ? 'everyone' : `${r.principalType} ${r.principalRef}`}</span>{r.prefix ? <> under <code className="font-mono text-xs">{r.prefix}</code></> : ' on the whole bucket'}</span>
                {can(ctx, 'policy.manage') && <RemoveBucketRule id={r.id!} />}
              </li>
            ))}
          </ul>
        )}
        {can(ctx, 'policy.manage') && <AddBucketRuleForm id={b.id} />}
      </div>
      {manage && (
        <div>
          <SectionTitle title="Delete this bucket" description="A bucket that still holds objects needs the typed name. Its objects stay recoverable for 7 days." />
          <DeleteBucketButton id={b.id} slug={b.slug} objects={b.objectCount} />
        </div>
      )}
    </section>
  )
}

async function ObjectDrawerView({ ctx, objectId, tab, closeHref, baseHref }: { ctx: Ctx; objectId: string; tab?: string; closeHref: string; baseHref: (extra: Record<string, string | undefined>) => string }) {
  let o: ObjectRow
  try { o = await getObject(ctx, objectId) } catch (e) {
    if (e instanceof DomainError && (e.code === 'NOT_FOUND' || e.code === 'FORBIDDEN')) {
      return <Drawer title="Object not found" closeHref={closeHref}><p className="text-sm text-ink-2">{e.code === 'FORBIDDEN' ? e.message : 'This object does not exist in this workspace, or you cannot see it.'}</p></Drawer>
    }
    throw e
  }
  const active = (['metadata', 'policy', 'links', 'activity'] as const).find((t) => t === tab) ?? 'metadata'
  const tabs = [{ key: 'metadata', label: 'Metadata' }, { key: 'policy', label: 'Policy' }, { key: 'links', label: 'Links' }, { key: 'activity', label: 'Activity' }].map((t) => ({ ...t, href: baseHref({ tab: t.key }) }))
  const mine = o.ownerType === (ctx.principal.kind === 'user' ? 'user' : 'api_key') && o.ownerId === principalId(ctx.principal)
  const writable = can(ctx, 'object.write') && o.state !== 'soft_deleted'
  return (
    <Drawer title={o.key} closeHref={closeHref}>
      <div className="mb-5 flex flex-wrap items-center gap-2"><StatusBadge status={o.state} />
        {o.state === 'available' && <a href={`/api/v1/objects/${o.id}/content`} className={buttonClass('primary', 'sm')}>Download</a>}
        {o.state === 'soft_deleted' ? <RestoreButton id={o.id} /> : can(ctx, 'object.delete') && (mine || can(ctx, 'object.delete_any')) && <DeleteObjectButton id={o.id} name={o.key.slice(o.key.lastIndexOf('/') + 1)} />}
      </div>
      {o.state === 'rejected' && <div className="mb-5"><Notice tone="deny" title="This upload was rejected">{o.rejectReason?.replace(/_/g, ' ')}</Notice></div>}
      {o.state === 'soft_deleted' && <div className="mb-5"><Notice tone="warn" title="Deleted">Readable by nobody. It is removed for good {o.purgeAfter ? timeAgo(o.purgeAfter) : 'in 7 days'}; restore it before then.</Notice></div>}
      <TabNav items={tabs} current={active} />
      {active === 'metadata' && (
        <div className="grid gap-6">
          <DescriptionList items={[
            { label: 'Size', value: o.state === 'available' ? `${formatBytes(o.sizeBytes)} (${o.sizeBytes.toLocaleString('en')} bytes)` : 'Not stored yet' },
            { label: 'Content type', value: <span className="break-all">{o.contentType}</span> },
            { label: 'SHA-256', value: o.sha256 ? <span className="flex items-center gap-2"><code className="break-all font-mono text-xs">{o.sha256}</code></span> : 'Not computed yet' },
            { label: 'Created', value: formatDateTime(o.createdAt) },
            { label: 'Available since', value: o.availableAt ? formatDateTime(o.availableAt) : 'Not yet' },
            { label: 'Expires', value: o.expiresAt ? `${formatDateTime(o.expiresAt)}${o.expiryReason === 'bucket_default' ? ' (bucket default)' : ''}` : 'Never' },
            { label: 'Last read', value: o.lastAccessedAt ? timeAgo(o.lastAccessedAt) : 'Never' },
            { label: 'Owner', value: `${o.ownerType === 'user' ? 'Person' : 'API key'} ${o.ownerId}` },
          ]} />
          <SectionTitle title="Edit" />
          <MetadataForm id={o.id} version={o.version} disabled={!writable} metadata={Object.entries(o.metadata).map(([k, v]) => `${k}=${v}`).join('\n')} tags={o.tags.join(', ')}
            expiresAt={o.expiresAt ? new Date(o.expiresAt.getTime() - o.expiresAt.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''} />
        </div>
      )}
      {active === 'policy' && <PolicyTab ctx={ctx} o={o} />}
      {active === 'links' && <LinksTab ctx={ctx} o={o} />}
      {active === 'activity' && <ActivityTab ctx={ctx} o={o} />}
    </Drawer>
  )
}

async function PolicyTab({ ctx, o }: { ctx: Ctx; o: ObjectRow }) {
  const p = await getObjectPolicy(ctx, o.id)
  const bucketRules = (await listBucketRules(ctx, o.bucketId).catch(() => [])).filter((r) => r.scope === 'bucket' || (r.scope === 'prefix' && o.key.startsWith(r.prefix ?? '\0')))
  const mine = o.ownerType === (ctx.principal.kind === 'user' ? 'user' : 'api_key') && o.ownerId === principalId(ctx.principal)
  const editable = can(ctx, 'policy.manage') || (mine && can(ctx, 'object.write'))
  return (
    <div className="grid gap-6">
      <AccessModeForm id={o.id} mode={p.accessMode} disabled={!editable} />
      <div>
        <SectionTitle title="Rules on this object" />
        {p.rules.length === 0 ? <p className="text-sm text-ink-2">None. The role and the bucket rules decide.</p> : (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {p.rules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <span><Badge tone={r.effect === 'deny' ? 'deny' : 'ok'}>{r.effect === 'deny' ? 'Deny' : 'Allow'}</Badge> <span className="ml-1">{r.actions.join(', ')}</span> for <span className="font-medium">{r.principalType === 'any' ? 'everyone' : `${r.principalType} ${r.principalRef}`}</span></span>
                {editable && <RemoveObjectRule id={o.id} ruleId={r.id!} />}
              </li>
            ))}
          </ul>
        )}
      </div>
      {bucketRules.length > 0 && <div><SectionTitle title="Inherited from the bucket" /><ul className="grid gap-1 text-sm text-ink-2">{bucketRules.map((r) => <li key={r.id}>{r.effect === 'deny' ? 'Deny' : 'Allow'} {r.actions.join(', ')} for {r.principalType === 'any' ? 'everyone' : `${r.principalType} ${r.principalRef}`}{r.prefix ? ` under ${r.prefix}` : ''}</li>)}</ul></div>}
      {editable && <div><SectionTitle title="Add a rule" /><AddObjectRuleForm id={o.id} /></div>}
    </div>
  )
}

async function LinksTab({ ctx, o }: { ctx: Ctx; o: ObjectRow }) {
  const links = can(ctx, 'link.read') ? await listLinks(ctx, { objectId: o.id }) : []
  const canCreate = can(ctx, 'link.create') && o.state === 'available'
  return (
    <div className="grid gap-6">
      {canCreate ? <CreateLinkForm id={o.id} disabled={false} /> : <p className="text-sm text-ink-2">{o.state === 'available' ? 'Your role cannot create links.' : 'Links can only point at available objects.'}</p>}
      <div>
        <SectionTitle title="Links to this object" />
        {links.length === 0 ? <p className="text-sm text-ink-2">No links yet.</p> : (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {links.map((l) => (
              <li key={l.id} className="grid gap-1 px-4 py-3 text-sm">
                <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-2"><StatusBadge status={l.status} />{l.label && <span className="text-ink-2">{l.label}</span>}</span>{l.status === 'active' && <span className="flex gap-2"><LinkCopy id={l.id} /><RevokeLinkButton id={l.id} /></span>}</div>
                <p className="tnum text-[13px] text-muted">Expires {formatDateTime(l.expiresAt)}; {l.downloadCount}{l.maxDownloads ? ` of ${l.maxDownloads}` : ''} download{l.downloadCount === 1 ? '' : 's'}{l.ipAllow ? `; only from ${l.ipAllow.join(', ')}` : ''}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

async function ActivityTab({ ctx, o }: { ctx: Ctx; o: ObjectRow }) {
  const [events, audit] = await Promise.all([
    can(ctx, 'link.read') ? listAccessEvents(ctx, { objectId: o.id, limit: 20 }) : Promise.resolve([]),
    can(ctx, 'audit.read') ? listAudit(ctx.workspaceId, { resourceId: o.id, limit: 20 }) : Promise.resolve({ rows: [], next: null }),
  ])
  return (
    <div className="grid gap-6">
      <div>
        <SectionTitle title="Link openings" description="Every attempt to use a signed link for this object." />
        {events.length === 0 ? <p className="text-sm text-ink-2">No one has opened a link yet.</p> : (
          <ul className="divide-y divide-line rounded-lg border border-line text-sm">
            {events.map((e) => <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5"><span><Badge tone={e.result === 'ok' ? 'ok' : 'deny'}>{e.result === 'ok' ? 'Opened' : e.result.replace('_', ' ')}</Badge> <span className="ml-1 text-ink-2">from {e.ip ?? 'unknown'}</span></span><time className="tnum text-[13px] text-muted" dateTime={e.at.toISOString()}>{formatDateTime(e.at)}</time></li>)}
          </ul>
        )}
      </div>
      <div>
        <SectionTitle title="Changes" />
        {!can(ctx, 'audit.read') ? <p className="text-sm text-ink-2">The change history is visible to admins.</p> : audit.rows.length === 0 ? <p className="text-sm text-ink-2">Nothing recorded.</p> : (
          <ul className="divide-y divide-line rounded-lg border border-line text-sm">
            {audit.rows.map((a) => <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5"><span>{auditLabel(a.action)}{a.actorName ? <span className="text-ink-2"> by {a.actorName}</span> : null}</span><time className="tnum text-[13px] text-muted" dateTime={a.at.toISOString()}>{formatDateTime(a.at)}</time></li>)}
          </ul>
        )}
      </div>
    </div>
  )
}

