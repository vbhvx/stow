import { config } from 'dotenv'
config({ path: '.env.local' })
config()

/** Demo data for local development: a verified user with onboarding done, a bucket, a few objects, a link and a rule. */
const { tx } = await import('../src/lib/db')
const { signup, setOnboardingStep } = await import('../src/modules/identity')
const { listWorkspaces, loadUserCtx } = await import('../src/modules/workspaces')
const { createBucket } = await import('../src/modules/buckets')
const { uploadDirect } = await import('../src/modules/objects/uploads')
const { createLink } = await import('../src/modules/links')
const { createRule } = await import('../src/modules/lifecycle')
const { drain } = await import('../src/modules/outbox')

const email = process.env.SEED_EMAIL ?? 'demo@stow.example'
const password = process.env.SEED_PASSWORD ?? 'demo-password-123'
const exists = await tx((t) => t.one('SELECT 1 FROM users WHERE email = $1', [email]), { readOnly: true })
if (exists) { console.log(`${email} already exists`); process.exit(0) }
const { userId } = await signup({ email, password, displayName: 'Demo User' }, {})
await tx((t) => t.query(`UPDATE users SET email_verified_at = now() WHERE id = $1`, [userId]))
await setOnboardingStep(userId, 'checklist', true)
const ws = (await listWorkspaces(userId))[0]!
const ctx = (await loadUserCtx(userId, ws.id))!
const bucket = await createBucket(ctx, { slug: 'my-first-bucket' })
const enc = (s: string) => new TextEncoder().encode(s)
const a = await uploadDirect(ctx, bucket.slug, { key: 'reports/q1-summary.txt', contentType: 'text/plain', data: enc('Quarter one, in summary.\n') })
await uploadDirect(ctx, bucket.slug, { key: 'tmp/scratch.txt', contentType: 'text/plain', data: enc('scratch\n') })
const l = await createLink(ctx, a.id, { ttlSeconds: 3600, maxDownloads: 3 })
await createRule(ctx, { name: 'Expire tmp/ after 24 hours', bucket: bucket.slug, prefix: 'tmp/', minAgeSeconds: 86_400 })
await drain(50)
console.log(`seeded ${email} / ${password}\nsample link: ${process.env.APP_URL ?? 'http://localhost:3000'}${l.path}`)
process.exit(0)
