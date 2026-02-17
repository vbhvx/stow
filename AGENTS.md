<!-- senior-loop -->
# Stow
File and object storage as a service: private buckets, objects that are only readable once verified, expiring and revocable signed links, access policies, lifecycle rules that delete old objects, webhooks, an audit log, quotas and a console.

## Stack
Next.js, React, PostgreSQL (`pg`), Tailwind CSS, TypeScript, Zod, Vitest

## Run locally
```bash
npm install
cp -n .env.example .env.local   # then fill it in
createdb stow
npm run db:migrate
npm run db:seed
npm run dev
npm run worker   # separate terminal
```

## Check your work
```bash
npm test
npm run typecheck
npm run lint
# focused: test:unit, test:int, test:api
```
Tests DROP or TRUNCATE data. Run them only against a scratch database (`stow_test`). `npm test` resets the public schema of whatever `DATABASE_URL` names.

## Layout
- `db/`
- `scripts/`
- `src/`: app, components, lib, modules
- `tests/`: api, integration, unit

## Rules
- Before writing code, explain your plan in plain English and wait for my OK.
- Make small changes: one slice a user can do end to end, readable in about two minutes.
- Never delete or rewrite files I did not mention.
- No new libraries, and no changes to stored data shapes, without asking.
- If the same bug survives two fixes, stop and tell me what you learned so I can restart clean.
- Money and quantities are stored as integer minor units (`amount_cents`). Keep each column's type and never do this math in floating point.
- In your summary, point me to every changed line that touches money, deletes or reshapes data, controls access, or sends data outside the app.

## Done means
Tests and typecheck pass where the project has them, and I have opened the page and seen it work.
