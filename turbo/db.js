import { DatabaseSync } from 'node:sqlite';
import companies from './companies.js';

export function openDb(file = 'jobs.db') {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS companies(
      name TEXT PRIMARY KEY, ats TEXT, slug TEXT,
      checked_at INTEGER DEFAULT 0, error TEXT);
    CREATE TABLE IF NOT EXISTS jobs(
      url TEXT PRIMARY KEY, company TEXT, title TEXT, location TEXT, match TEXT,
      first_seen INTEGER, last_seen INTEGER, open INTEGER DEFAULT 1, applied INTEGER DEFAULT 0);
  `);
  // Upgrade databases created by the first version.
  const have = db.prepare('PRAGMA table_info(jobs)').all().map(c => c.name);
  if (!have.includes('saved')) db.exec('ALTER TABLE jobs ADD COLUMN saved INTEGER DEFAULT 0');
  if (!have.includes('stage')) {
    db.exec("ALTER TABLE jobs ADD COLUMN stage TEXT DEFAULT ''");
    db.exec("UPDATE jobs SET stage='Applied' WHERE applied=1");
  }
  if (!have.includes('note')) db.exec("ALTER TABLE jobs ADD COLUMN note TEXT DEFAULT ''");
  db.exec(`CREATE INDEX IF NOT EXISTS jobs_company ON jobs(company);
    CREATE INDEX IF NOT EXISTS jobs_open_seen ON jobs(open, first_seen DESC);`);
  const add = db.prepare('INSERT OR IGNORE INTO companies(name) VALUES(?)');
  for (const name of companies) add.run(name);
  return db;
}
