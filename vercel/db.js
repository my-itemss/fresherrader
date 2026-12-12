import { createClient } from '@libsql/client';
import { createHash } from 'node:crypto';
import companies from './companies.js';

// Turso is hosted SQLite. Locally, "file:jobs.db" is a plain SQLite file.
export function openDb(url = process.env.TURSO_DATABASE_URL || 'file:jobs.db') {
  return createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
}
export async function all(db, sql, args = []) {
  const r = await db.execute({ sql, args });
  return r.rows.map(row => Object.fromEntries(r.columns.map((c, i) => [c, row[i]])));
}
export const one = async (...a) => (await all(...a))[0];
export const bumpRev = db => db.execute("UPDATE meta SET value = value + 1 WHERE key='rev'");

export async function ensureSchema(db) {
  await db.batch([
    'CREATE TABLE IF NOT EXISTS companies(name TEXT PRIMARY KEY, ats TEXT, slug TEXT, checked_at INTEGER DEFAULT 0, error TEXT)',
    `CREATE TABLE IF NOT EXISTS jobs(url TEXT PRIMARY KEY, company TEXT, title TEXT, location TEXT, match TEXT,
      first_seen INTEGER, last_seen INTEGER, closed_at INTEGER DEFAULT 0, open INTEGER DEFAULT 1,
      saved INTEGER DEFAULT 0, stage TEXT DEFAULT '', note TEXT DEFAULT '')`,
    'CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value INTEGER)',
    'CREATE INDEX IF NOT EXISTS jobs_company ON jobs(company)',
    "INSERT OR IGNORE INTO meta(key,value) VALUES ('rev',1),('lock',0),('finished_at',0),('auto',0),('total',0),('checked',0),('companies_hash',0)",
  ], 'write');
  // Only touch the companies table when companies.js has changed.
  const hash = parseInt(createHash('sha1').update(companies.join('|')).digest('hex').slice(0, 8), 16);
  if ((await one(db, "SELECT value FROM meta WHERE key='companies_hash'")).value !== hash) {
    await db.batch([
      ...companies.map(name => ({ sql: 'INSERT OR IGNORE INTO companies(name) VALUES(?)', args: [name] })),
      { sql: "UPDATE meta SET value=? WHERE key='companies_hash'", args: [hash] },
      "UPDATE meta SET value=(SELECT count(*) FROM companies) WHERE key='total'",
    ], 'write');
  }
}
