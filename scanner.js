import { sources, discover, addDetails, OVERRIDES } from './sources.js';
import { classify } from './filter.js';

const details = new Map();
const DAY = 86400000;

export function saveJobs(db, company, jobs, now = Date.now()) {
  const upsert = db.prepare(`
    INSERT INTO jobs(url,company,title,location,match,first_seen,last_seen) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(url) DO UPDATE SET title=excluded.title, location=excluded.location,
      match=excluded.match, last_seen=excluded.last_seen, open=1`);
  db.prepare('UPDATE jobs SET open=0 WHERE company=?').run(company);
  for (const j of jobs) {
    const match = classify(j);
    if (match && j.url) upsert.run(j.url, company, j.title, j.location, match, now, now);
  }
}

async function scanCompany(db, c) {
  let { ats, slug } = c;
  const override = OVERRIDES[c.name];
  if (override) [ats, slug] = override;
  // Unknown companies are probed once; "none" is retried weekly.
  else if (!ats || (ats === 'none' && Date.now() - c.checked_at > 7 * DAY)) ({ ats, slug } = await discover(c.name));
  else if (ats === 'none') return;

  let error = null;
  if (ats && ats !== 'none') {
    try {
      saveJobs(db, c.name, await addDetails(await sources[ats](slug), details));
    } catch (e) {
      error = e.message; // keep the old jobs if a fetch fails
    }
  }
  db.prepare('UPDATE companies SET ats=?, slug=?, checked_at=?, error=? WHERE name=?')
    .run(ats, slug, Date.now(), error, c.name);
}

let running = false;
export const status = { running: false, done: 0, total: 0, finishedAt: null };

export async function scan(db, concurrency = 8) {
  if (running) return; // never overlap two scans
  running = true;
  const queue = db.prepare('SELECT * FROM companies').all();
  Object.assign(status, { running: true, done: 0, total: queue.length });
  try {
    await Promise.all(Array.from({ length: concurrency }, async () => {
      while (queue.length) {
        const c = queue.shift();
        try { await scanCompany(db, c); } catch (e) { console.error(c.name, e.message); }
        status.done++;
      }
    }));
  } finally {
    running = false;
    Object.assign(status, { running: false, finishedAt: Date.now() });
  }
}
