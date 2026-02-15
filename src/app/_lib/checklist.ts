import 'server-only'
import { env } from '@/lib/env'
import { tx } from '@/lib/db'
import { can, type Ctx } from '@/modules/workspaces/rbac'

export type ChecklistKey = 'bucket' | 'upload' | 'link' | 'access' | 'rule' | 'apikey'

export interface ChecklistItem {
  key: ChecklistKey
  title: string
  description: string
  /** `skipped` means the person's role cannot do it, so it does not hold up "all done". */
  state: 'done' | 'todo' | 'skipped'
  href?: string
  note?: string
}

export interface Checklist {
  items: ChecklistItem[]
  total: number
  done: number
  allDone: boolean
  /** The state of the most recent object, so the upload step can say "waiting" while it verifies. */
  latestObject: { id: string; key: string; state: string } | null
  firstBucket: { id: string; slug: string } | null
  availableObjectId: string | null
}

/** The six launch-checklist items with their done-state read from the database now. One loader for onboarding and the dashboard. */
export async function loadChecklist(user: { emailVerified: boolean }, ctx: Ctx): Promise<Checklist> {
  const r = await tx(async (t) => {
    const w = ctx.workspaceId
    const bucket = await t.one<{ id: string; slug: string }>(`SELECT id, slug FROM buckets WHERE workspace_id = $1 AND deleted_at IS NULL ORDER BY created_at LIMIT 1`, [w])
    const latest = await t.one<{ id: string; key: string; state: string }>(`SELECT id, key, state FROM objects WHERE workspace_id = $1 AND state IN ('pending','verifying','available','rejected') ORDER BY created_at DESC LIMIT 1`, [w])
    const avail = await t.one<{ id: string }>(`SELECT id FROM objects WHERE workspace_id = $1 AND state = 'available' ORDER BY created_at DESC LIMIT 1`, [w])
    const counts = await t.one<{ links: number; access: number; rules: number; keys: number }>(
      `SELECT (SELECT count(*)::int FROM signed_links WHERE workspace_id = $1) AS links, (SELECT count(*)::int FROM access_events WHERE workspace_id = $1 AND result = 'ok') AS access,
              (SELECT count(*)::int FROM lifecycle_rules WHERE workspace_id = $1) AS rules, (SELECT count(*)::int FROM api_keys WHERE workspace_id = $1 AND revoked_at IS NULL) AS keys`, [w])
    return { bucket, latest, avail, counts: counts! }
  }, { readOnly: true })

  const pick = (allowed: boolean, why: string, isDone: boolean, note?: string): Pick<ChecklistItem, 'state' | 'note'> =>
    isDone ? { state: 'done' } : !allowed ? { state: 'skipped', note: why } : { state: 'todo', note }
  const needsVerified = user.emailVerified ? undefined : 'Verify your email first.'
  const items: ChecklistItem[] = [
    { key: 'bucket', title: 'Create your first bucket', description: 'A bucket holds objects and has its own access rules. New buckets are private.', ...pick(can(ctx, 'bucket.manage'), 'Your role cannot create buckets.', !!r.bucket), href: '/app/storage' },
    { key: 'upload', title: 'Upload a sample file and wait for it to become available', description: 'Uploads are checked for size, checksum and content type before anyone can read them.', ...pick(can(ctx, 'object.write'), 'Your role cannot upload.', !!r.avail), href: '/app/storage' },
    { key: 'link', title: 'Create a signed link with a time limit', description: 'Anyone with the link can download the file until it expires, with no account.', ...pick(can(ctx, 'link.create'), 'Your role cannot create links.', r.counts.links > 0, needsVerified), href: '/app/links' },
    { key: 'access', title: 'Open the link and see the access in the log', description: 'Every use of a link is recorded: when, from where and whether it worked.', ...pick(can(ctx, 'link.read'), 'Your role cannot view links.', r.counts.access > 0), href: '/app/audit' },
    { key: 'rule', title: 'Add a lifecycle rule', description: 'A rule deletes old objects for you, after a dry run shows what it would touch.', ...pick(can(ctx, 'lifecycle.manage'), 'Your role cannot manage lifecycle rules.', r.counts.rules > 0), href: '/app/lifecycle' },
    { key: 'apikey', title: 'Create an API key', description: 'Lets your own code call Stow for this workspace.', ...pick(can(ctx, 'apikey.manage'), 'Your role cannot manage API keys.', r.counts.keys > 0, needsVerified), href: '/app/settings/api-keys' },
  ]
  const applicable = items.filter((i) => i.state !== 'skipped')
  const done = applicable.filter((i) => i.state === 'done').length
  return { items, total: applicable.length, done, allDone: done === applicable.length, latestObject: r.latest ?? null, firstBucket: r.bucket ?? null, availableObjectId: r.avail?.id ?? null }
}

/** True when sent mail lands in the dev inbox at /dev/mail (same rule as that page). */
export const devMailAvailable = () => env().NODE_ENV !== 'production' && !env().RESEND_API_KEY
