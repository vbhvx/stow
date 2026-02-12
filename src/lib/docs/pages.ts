import { slugify, type DocPage } from './types'

// Every statement here is checked against the code. Where the design documents state a target the code does not prove, the page says so.

const RAW_PAGES: DocPage[] = [
  {
    slug: 'quick-start', title: 'Quick start', group: 'Start', summary: 'Sign up, make a bucket, upload a file, share it with a link that expires.',
    blocks: [
      { type: 'h2', text: 'In the console' },
      { type: 'ol', items: ['[Sign up](/signup). You get a personal workspace on the Free plan.', 'Finish the four onboarding steps. The last one is a checklist that does each thing for real: bucket, upload, signed link, opening it, lifecycle rule, API key.', 'Open **Storage**, drop a file into your bucket, and wait for the state to read **Available**.', 'Open the object, choose **Links**, and create a link that lasts an hour.'] },
      { type: 'h2', text: 'From code' },
      { type: 'p', text: 'Create a key under Settings, API keys (your email must be verified), then:' },
      { type: 'code', lang: 'bash', title: 'Upload and share', code: `export STOW=http://localhost:3000/api/v1\nexport KEY=stw_live_xxxxxxxx_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx\n\n# 1. create a bucket (private by default)\ncurl -s $STOW/buckets -H "Authorization: Bearer $KEY" -H 'content-type: application/json' -d '{"name":"my-first-bucket"}'\n\n# 2. start an upload, send the bytes, complete it\nSIZE=$(wc -c < report.pdf)\ncurl -s $STOW/buckets/my-first-bucket/uploads -H "Authorization: Bearer $KEY" -H 'content-type: application/json' \\\n  -d "{\\"key\\":\\"reports/q1.pdf\\",\\"size\\":$SIZE,\\"content_type\\":\\"application/pdf\\"}"\ncurl -s -X PUT --data-binary @report.pdf -H "Authorization: Bearer $KEY" http://localhost:3000/api/v1/uploads/UPLOAD_ID/content\ncurl -s -X POST -H "Authorization: Bearer $KEY" $STOW/uploads/UPLOAD_ID/complete\n\n# 3. share it for one hour, three downloads\ncurl -s $STOW/objects/OBJECT_ID/links -H "Authorization: Bearer $KEY" -H 'content-type: application/json' -d '{"ttl_seconds":3600,"max_downloads":3}'` },
      { type: 'callout', title: 'Run it yourself', text: 'See the README for `npm run dev`, the database URL and the worker. Mail and storage are local: messages land in the [dev inbox](/dev/mail) and bytes in a folder on disk.' },
    ],
  },
  {
    slug: 'buckets-and-objects', title: 'Buckets and objects', group: 'Concepts', summary: 'What a bucket is, how keys and folders work, and the states an object moves through.',
    blocks: [
      { type: 'h2', text: 'Buckets' },
      { type: 'p', text: 'A bucket is a named container inside a workspace. Names are 3 to 63 lowercase letters, numbers and hyphens, unique per workspace. A bucket is **private** unless you set it to public read. It can also carry an allow-list of content types, a size cap and a default expiry for new objects.' },
      { type: 'p', text: 'Deleting a bucket that still holds objects needs `force=true` (the console asks you to type the name). Its objects then enter the 7-day deleted state.' },
      { type: 'h2', text: 'Keys and folders' },
      { type: 'p', text: 'An object key is up to 1024 bytes of UTF-8, normalised to NFC. It cannot start with a slash, end with one, or contain `.` or `..` segments, empty segments, backslashes or control characters. Folders are not stored: they are the part of a key before a slash, grouped when you list with a delimiter, like S3 common prefixes.' },
      { type: 'p', text: 'Bytes are stored under opaque ids, never under the key, so odd characters never touch the storage layer.' },
      { type: 'h2', text: 'Object states' },
      { type: 'table', head: ['State', 'Meaning'], rows: [['`pending`', 'The upload session is open; no bytes are readable.'], ['`verifying`', 'Bytes arrived; size, checksum and content type are being checked.'], ['`available`', 'Passed every check. The only readable state.'], ['`rejected`', 'A check failed, with a reason. The key is free again.'], ['`missing`', 'Marked by the nightly reconcile when bytes are gone from storage.'], ['`soft_deleted`', 'Deleted. Unreadable, restorable for 7 days.'], ['`purged`', 'Bytes removed; only a metadata tombstone remains.']] },
      { type: 'h3', text: 'Metadata and tags' },
      { type: 'p', text: 'Up to 20 metadata keys (lowercase, up to 64 characters) and 2 KB in total, plus up to 10 tags. Lifecycle rules match tags; search matches names and metadata values.' },
    ],
  },
  {
    slug: 'uploads', title: 'Uploads', group: 'Concepts', summary: 'The three-call upload, the checks every file passes, and what the console tray shows.',
    blocks: [
      { type: 'p', text: 'Uploading is three calls: start a session, send the bytes, complete it. A fourth path, a small multipart POST, does all three for files up to 4 MB.' },
      { type: 'ol', items: ['`POST /buckets/{id}/uploads` with the key, the exact size, the content type and optionally the SHA-256. Stow checks the key, the size against the bucket and plan, the type against the bucket allow-list, and your quota, then returns `upload_url`.', '`PUT` the raw bytes to `upload_url`. `Content-Length` is required and must equal the declared size; a different length is refused with 422 and nothing is kept.', '`POST /uploads/{id}/complete`. The object becomes `verifying` and a job checks it.'] },
      { type: 'h2', text: 'What verification checks' },
      { type: 'ul', items: ['The stored size equals the declared size.', 'The SHA-256 of the stored bytes equals the checksum you declared, if you declared one (`checksum_mismatch`).', 'The first bytes of the file agree with the declared content type (`type_mismatch`). PNG, JPEG, GIF, WebP, PDF, ZIP, gzip and MP3 are recognised; plain text and JSON cannot be disproved, but a declared binary type with the wrong signature is rejected.'] },
      { type: 'p', text: 'Only then are the bytes moved to their final location and the object marked `available`. Until that moment reading it answers 409 `object_not_available`.' },
      { type: 'callout', tone: 'warn', title: 'Storage in this build', text: 'Bytes go to a local disk folder through a storage-provider interface. They pass through the Stow server; there is no presigned direct-to-cloud upload because no cloud provider is wired.' },
      { type: 'h2', text: 'Console upload manager' },
      { type: 'p', text: 'Drag files in, or use the file button. Each file hashes in your browser, uploads with progress, then verifies. The tray at the bottom right keeps running while you navigate, and failed files can be retried.' },
    ],
  },
  {
    slug: 'access-policies', title: 'Access policies', group: 'Concepts', summary: 'Roles, rules, owner-only objects and API key scopes, and the order they are applied.',
    blocks: [
      { type: 'h2', text: 'Roles' },
      { type: 'table', head: ['Role', 'Can'], rows: [['Owner', 'Everything, plus billing and deleting the workspace.'], ['Admin', 'Everything except billing and workspace deletion: buckets, rules, keys, webhooks, members, audit.'], ['Member', 'Read, upload, share, and delete their own objects.'], ['Viewer', 'Read only.']] },
      { type: 'h2', text: 'Order of decisions' },
      { type: 'ol', items: ['An API key scoped to other buckets sees nothing here: the bucket answers 404.', 'Any matching **deny** rule refuses the action.', 'An object set to **owner only** refuses everyone but its owner and admins, unless an allow rule names them.', 'The role (or key permission) allows or does not.', 'A matching **allow** rule can grant what the role does not.', 'Otherwise: denied.'] },
      { type: 'p', text: 'Rules live on a bucket, on a prefix inside it, or on a single object. They name a role, a person, an API key, or everyone, and any of read, write, delete and share.' },
      { type: 'h2', text: 'Public read' },
      { type: 'p', text: 'A `public_read` bucket serves its available objects at `/pub/{bucket id}/{key}` with no sign-in. Responses are sent with `nosniff` and a sandbox policy, and types a browser could run are always downloads. Objects set to owner only are never served this way.' },
    ],
  },
  {
    slug: 'signed-urls', title: 'Signed URLs', group: 'Concepts', summary: 'Expiring, revocable links a recipient opens without an account.',
    blocks: [
      { type: 'p', text: 'A link lasts from **10 seconds to 7 days**, can have a download limit and an IP allow-list, and is opened at `/s/{token}` (a page with a Download button) or fetched directly from `/dl/{token}`.' },
      { type: 'code', lang: 'json', title: 'POST /objects/{id}/links', code: '{ "ttl_seconds": 3600, "max_downloads": 3, "disposition": "attachment", "ip_allow": ["203.0.113.0/24"], "label": "For the auditors" }' },
      { type: 'h2', text: 'When a link stops working' },
      { type: 'table', head: ['Cause', 'Answer'], rows: [['Time ran out', '410 `link_expired`'], ['Download limit reached', '410 `link_expired`'], ['Revoked', '410 `link_revoked`'], ['Object deleted, or its own expiry passed', '410 `link_revoked` / `link_expired`'], ['Signature wrong or edited', '403 `invalid_signature`'], ['IP not on the allow-list', '403 `forbidden`'], ['Monthly egress used up', '402 `quota_exceeded`']] },
      { type: 'p', text: 'A link can never outlive its object: its expiry is cut to the object\'s. Downloads are counted atomically, so concurrent requests cannot exceed the limit. Every attempt is written to the audit log with the address it came from.' },
      { type: 'p', text: 'A token carries the link id, the key id, the expiry and an HMAC-SHA256 made with a per-workspace secret. Rotating the key in Settings, Workspace signs new links with a fresh key; old links keep working until they expire. Creating links needs a verified email.' },
    ],
  },
  {
    slug: 'lifecycle-rules', title: 'Lifecycle rules', group: 'Concepts', summary: 'Delete or flag old objects by prefix, tag and age, with a dry run first.',
    blocks: [
      { type: 'p', text: 'A rule picks objects in one bucket by key prefix, optional tag and a minimum age counted from when the object became available, or from its last read. The action is **expire** (move to the deleted state for 7 days, then remove the bytes) or **mark cold** (a flag; bytes stay).' },
      { type: 'ul', items: ['New rules are saved turned off.', '**Dry run** reports "142 objects, 1.2 GB would be affected" and changes nothing. Dry runs are kept in the run history.', 'Rules that are on run every 15 minutes, in batches of 1000. **Run now** runs one immediately.', 'Objects with their own expiry, or a bucket default expiry, are expired by a separate 5-minute check. A rule can only shorten an object\'s life.', 'Expiring an object revokes its signed links, writes `object.expired` to the audit log, queues a webhook and notifies admins.'] },
      { type: 'h2', text: 'Example' },
      { type: 'code', lang: 'bash', code: `curl -s $STOW/lifecycle-rules -H "Authorization: Bearer $KEY" -H 'content-type: application/json' \\\n  -d '{"name":"tmp after 24h","bucket":"my-first-bucket","prefix":"tmp/","min_age_seconds":86400}'` },
    ],
  },
  {
    slug: 'webhooks', title: 'Webhooks', group: 'Guides', summary: 'Signed events when objects are created, deleted, expired, rejected or a quota threshold is crossed.',
    blocks: [
      { type: 'table', head: ['Event', 'When'], rows: [['`object.created`', 'An upload passed verification.'], ['`object.rejected`', 'An upload failed a check.'], ['`object.deleted`', 'An object was deleted, or its bucket was.'], ['`object.expired`', 'A rule or an expiry date removed it.'], ['`signedurl.accessed`', 'Someone tried a link (result in the payload).'], ['`quota.threshold`', 'A meter reached 80% or 100% for the month.']] },
      { type: 'p', text: 'Each delivery is a JSON POST with `Stow-Event-Id` and `Stow-Signature: t=<unix time>,v1=<hex>`, where the value is the HMAC-SHA256 of `t.body` using your endpoint secret. Reply 2xx within 10 seconds. Failures retry after 1 minute, 5 minutes, 30 minutes, 2 hours, 12 hours and 24 hours, then are marked failed. Deduplicate on the event id.' },
      { type: 'code', lang: 'ts', title: 'Verify a delivery', code: `import { createHmac, timingSafeEqual } from 'node:crypto'\n\nexport function verify(secret: string, header: string, body: string) {\n  const [t, v1] = header.split(',').map((p) => p.split('=')[1]!)\n  const want = createHmac('sha256', secret).update(\`\${t}.\${body}\`).digest('hex')\n  return Math.abs(Date.now() / 1000 - Number(t)) < 300 && timingSafeEqual(Buffer.from(want), Buffer.from(v1!))\n}` },
      { type: 'callout', text: 'Endpoints must be HTTPS on a public address. Private and loopback addresses are refused unless the server is started with `WEBHOOK_ALLOW_PRIVATE=1` for development.' },
    ],
  },
  {
    slug: 'authentication', title: 'Authentication and keys', group: 'Guides', summary: 'Sessions, two-step sign-in, API keys and the rules that tie them together.',
    blocks: [
      { type: 'ul', items: ['**Console**: an HttpOnly session cookie, stored server side as a hash and revocable from Settings, Security. Sign-ups verify their email by link; password reset signs out every device.', '**Two-step**: an authenticator app (RFC 6238), an emailed 6-digit code, or a one-time recovery code.', '**API keys**: `Authorization: Bearer stw_live_<prefix>_<secret>`. Only a peppered SHA-256 of the secret is stored. A key has one permission (read, write or admin) and optionally a list of buckets. Creating one needs a verified email.', '**Cookies and CSRF**: cookie-authenticated writes must come from the same origin; Bearer requests are not subject to that check.'] },
      { type: 'callout', title: 'Deactivation', text: 'When a workspace\'s only owner deactivates their account, the workspace is suspended: its keys and signed links stop working until they log in and reactivate. Deleting an account removes the workspaces they alone belong to.' },
    ],
  },
  {
    slug: 'errors-and-limits', title: 'Errors, quotas and rate limits', group: 'Guides', summary: 'The problem+json format, stable codes, plan quotas and the request limits.',
    blocks: [
      { type: 'code', lang: 'json', title: 'RFC 9457 problem+json', code: '{ "type": "https://stow.example/errors/quota_exceeded", "title": "This upload would exceed your 1.00 GB storage quota.", "status": 402, "code": "quota_exceeded", "request_id": "req_0f3a…" }' },
      { type: 'table', head: ['Code', 'Status', 'Meaning'], rows: [['`unauthenticated`', '401', 'No valid key or session.'], ['`forbidden`', '403', 'Authenticated, but your role or key cannot do this.'], ['`not_found`', '404', 'Missing, or in another workspace. The two look the same.'], ['`validation`', '422', 'A field failed; `field` names it.'], ['`conflict`', '409', 'For example the key already exists.'], ['`object_not_available`', '409', 'Not in the `available` state.'], ['`quota_exceeded` / `plan_limit`', '402', 'A quota or plan limit is full.'], ['`too_large` / `mime_not_allowed`', '413 / 415', 'Over the size cap, or a type the bucket refuses.'], ['`checksum_mismatch` / `size_mismatch`', '422', 'The bytes do not match what you declared.'], ['`precondition_failed`', '412', '`If-Match` did not match the current version.'], ['`rate_limited`', '429', 'Wait for `Retry-After` seconds.']] },
      { type: 'h2', text: 'Quotas' },
      { type: 'p', text: 'Storage, object count, monthly egress and monthly API calls are enforced per plan. Storage is checked and reserved atomically at upload start. At 80% and 100% of any meter the workspace gets a notification and a `quota.threshold` event. Request limits are 600 reads and 300 writes per minute per key or person; the response carries `RateLimit-Limit`, `RateLimit-Remaining` and `Retry-After`.' },
    ],
  },
  {
    slug: 'self-hosting', title: 'Run it yourself', group: 'Guides', summary: 'Environment, database, the worker and what is simulated.',
    blocks: [
      { type: 'p', text: 'Stow is a Next.js app plus an optional worker, backed by PostgreSQL. See `README.md` for the exact commands.' },
      { type: 'table', head: ['Setting', 'Purpose'], rows: [['`DATABASE_URL`', 'Local or hosted PostgreSQL.'], ['`SESSION_PEPPER`, `ENCRYPTION_KEY`', '32+ random characters each.'], ['`STORAGE_ROOT`', 'Folder for the disk object store.'], ['`CRON_SECRET`', 'Bearer secret for `POST /api/internal/jobs?task=minute|lifecycle|hourly|nightly`.'], ['`GOOGLE_*`, `GITHUB_*`', 'Optional OAuth; a button appears only when both values are set.']] },
      { type: 'p', text: 'Run `npm run worker` for the schedule (queue and webhooks every 20 seconds, lifecycle rules every 15 minutes, purge and stale uploads hourly, renewals, counters and reconcile nightly), or call the jobs endpoint from a scheduler.' },
      { type: 'callout', tone: 'warn', title: 'Simulated in this build', text: 'Billing (no payment provider), email (a dev inbox), the object store (local disk behind a provider interface), support replies and OAuth unless you configure it. Nothing calls out to a third party.' },
    ],
  },
]

const ORDER = ['quick-start', 'buckets-and-objects', 'uploads', 'access-policies', 'signed-urls', 'lifecycle-rules', 'webhooks', 'authentication', 'errors-and-limits', 'self-hosting']
if (RAW_PAGES.length !== ORDER.length || RAW_PAGES.some((p) => !ORDER.includes(p.slug))) throw new Error('Docs page order is out of date')

export const DOC_PAGES: DocPage[] = ORDER.map((slug) => RAW_PAGES.find((p) => p.slug === slug)!)
export const DOC_BY_SLUG = new Map(DOC_PAGES.map((p) => [p.slug, p]))
export const DOC_GROUPS: DocPage['group'][] = ['Start', 'Concepts', 'Guides']

/** What the client-side search box filters: page titles plus their section headings. */
export function docsIndex() {
  const pages = DOC_PAGES.map((p) => ({
    href: `/docs/${p.slug}`, title: p.title, group: p.group as string,
    headings: p.blocks.flatMap((b) => (b.type === 'h2' || b.type === 'h3' ? [{ text: b.text, id: slugify(b.text) }] : [])),
  }))
  pages.push({ href: '/docs/api', title: 'API reference', group: 'Reference', headings: [{ text: 'Conventions', id: 'conventions' }, { text: 'Endpoints', id: 'endpoints' }] })
  return pages
}
