import { config } from 'dotenv'
config({ path: '.env.local' })
config()

/** Prints a fresh session token for the seeded demo user (for curl and browser testing). Usage: npm run dev-session */
const { login } = await import('../src/modules/identity')
const r = await login({ email: process.env.SEED_EMAIL ?? 'demo@stow.example', password: process.env.SEED_PASSWORD ?? 'demo-password-123' }, {})
console.log(r.sessionToken)
process.exit(0)
