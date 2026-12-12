// Copies your saved jobs, stages and notes from the old jobs.db into the new database.
// Usage: node scripts/import.js path/to/old/jobs.db   (set TURSO_* first to target Turso)
import { DatabaseSync } from 'node:sqlite';
import { openDb, ensureSchema, bumpRev } from '../db.js';

const src = new DatabaseSync(process.argv[2] || 'jobs.db', { readOnly: true });
const db = openDb();
await ensureSchema(db);
const rows = src.prepare("SELECT * FROM jobs WHERE saved=1 OR stage<>'' OR open=1").all();
await db.batch(rows.map(r => ({
  sql: `INSERT OR IGNORE INTO jobs(url,company,title,location,match,first_seen,last_seen,open,saved,stage,note) VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
  args: [r.url, r.company, r.title, r.location, r.match, r.first_seen, r.last_seen, r.open, r.saved, r.stage || '', r.note || ''],
})), 'write');
await bumpRev(db);
console.log(`Imported ${rows.length} jobs.`);
