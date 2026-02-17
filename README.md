# Stow

File and object storage as a service: private buckets, objects that are only readable once verified, expiring and revocable signed links, access policies, lifecycle rules that delete old objects, webhooks, an audit log, quotas and a console. Stow owns who may read or write which object and when it is deleted; a storage provider owns the bytes.

## Stack

Next.js 15 (App Router) and React 19, TypeScript, Tailwind 4, PostgreSQL via `pg` (raw SQL, forward-only migrations), Zod, Argon2id, an in-repo RFC 6238 TOTP (`otpauth`), Vitest. One Next.js app (console, public pages, REST API under `/api/v1`, link delivery) plus an optional worker (`npm run worker`) that runs the same job code on timers.

## Run it

```bash
npm install
createdb stow
cp .env.example .env.local          # set DATABASE_URL and the two 32+ character secrets
npm run db:migrate
npm run db:seed                     # optional: demo@stow.example / demo-password-123 with a bucket, objects, a link and a rule
npm run dev                         # http://localhost:3000
npm run worker                      # optional second process; set WORKER_INLINE=0 when you run it
```

Mail goes to a dev inbox at `/dev/mail`. Uploaded bytes go to `STORAGE_ROOT` (default `./.data/objects`).

## Test, lint, build

```bash
DATABASE_URL=postgresql://localhost:5432/stow_test npm test    # resets the public schema of that LOCAL database
npm run typecheck && npm run lint && npm run build
```

Tests refuse any non-local database host. Suites: `tests/unit` (storage, sniffing, policy engine, tokens), `tests/integration` (uploads, quotas, links, lifecycle, keys, webhooks, billing, members, account lifecycle) and `tests/api` (the REST routes called end to end).

## Layout

- `src/modules/*`: domain services (workspaces, buckets, objects and uploads, policies, links, lifecycle, usage, apikeys, webhooks, billing, inbox, notifications, audit, outbox, jobs, identity). Every query on tenant data carries a `workspace_id` predicate.
- `src/lib/storage`: the `ObjectStore` provider interface and the local disk implementation; `sniff.ts` does magic-byte checks.
- `src/app/api/v1`: REST routes; `src/app/dl`, `s`, `pub`: link and public delivery.
- `src/app/app`: the console; `src/app/(marketing)`: public pages and docs; `db/migrations`: schema.

## Environment

See `.env.example`. Required: `DATABASE_URL`, `SESSION_PEPPER`, `ENCRYPTION_KEY`. Optional: `STORAGE_ROOT`, `CRON_SECRET` (enables `POST /api/internal/jobs?task=minute|lifecycle|hourly|nightly`), `GOOGLE_*` and `GITHUB_*` (OAuth buttons appear only when configured), `WEBHOOK_ALLOW_PRIVATE`, `WORKER_INLINE`, `HIBP_DISABLED`.

## Simulation boundaries

- **Storage**: a disk folder behind `ObjectStore`. No S3, R2 or any cloud call. Bytes stream through the Stow server; there are no presigned direct-to-cloud uploads.
- **Billing**: simulated. Plans, cards (brand and last four only) and invoices are database rows. No payment provider exists.
- **Email**: written to the `dev_mail` table and shown at `/dev/mail`. No provider is called.
- **Support**: inbox threads get a clearly labelled automatic reply; there is no live desk.
- **OAuth**: real code, inert until client ids are configured. Not exercised in tests.
- **Webhooks** are the only outbound HTTP, to URLs the workspace owner configures (HTTPS and public addresses only unless `WEBHOOK_ALLOW_PRIVATE=1`).

See `docs/USER_FLOW.md` for the flow as built and its deviations from the spec.
