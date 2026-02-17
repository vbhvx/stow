import pg from 'pg'
import { migrate } from '../scripts/migrate'

/** Resets the schema of the database named by DATABASE_URL (a scratch database) and migrates it. */
export default async function setup() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL must point at a scratch database, for example postgresql://me@localhost:5432/build_stow')
  const host = new URL(url).hostname
  if (host !== 'localhost' && host !== '127.0.0.1') throw new Error('tests only run against a local database')
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
  await c.end()
  await migrate(url)
}
