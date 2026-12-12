import { EventEmitter } from 'node:events';
import { sources, discover, addDetails, OVERRIDES, GUESSES } from './sources.js';
import { classify } from './filter.js';

const details = new Map();
const DAY = 86400000;

// 'jobs' fires when jobs appear or close; 'status' fires as the scan progresses.
export const events = new EventEmitter();

export function saveJobs(db, company, jobs, now = Date.now()) {
  const known = new Map(db.prepare('SELECT url, open FROM jobs WHERE company=?').all(company).map(r => [r.url, r.open]));
  const matched = [];
  for (const j of jobs) {
    const match = classify(j);
    if (match && j.url) matched.push([j, match]);
  }
  const seen = new Set(matched.map(([j]) => j.url));
  const upsert = db.prepare(`
    INSERT INTO jobs(url,company,title,location,match,first_seen,last_seen) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(url) DO UPDATE SET title=excluded.title, location=excluded.location,
      match=excluded.match, last_seen=excluded.last_seen, open=1`);
  const close = db.prepare('UPDATE jobs SET open=0 WHERE url=?');
  const added = [];
  let changed = false;
  db.exec('BEGIN'); // one transaction per company is much faster than one per job
  try {
    for (const [url, open] of known) if (open && !seen.has(url)) { close.run(url); changed = true; }
    for (const [j, match] of matched) {
      if (!known.has(j.url)) added.push({ company, title: j.title, location: j.location, url: j.url });
      else if (known.get(j.url) === 0) changed = true;
      upsert.run(j.url, company, j.title, j.location, match, now, now);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  if (added.length || changed) events.emit('jobs', added);
  return { added, changed };
}

async function scanCompany(db, c) {
  let { ats, slug } = c, jobs = null;
  const fixed = OVERRIDES[c.name], guess = GUESSES[c.name];
  if (fixed) [ats, slug] = fixed;
  else if (guess && !ats) [ats, slug] = guess;
  // Unknown companies are probed once; "none" is retried weekly.
  else if (!ats || (ats === 'none' && Date.now() - c.checked_at > 7 * DAY)) ({ ats, slug, jobs } = await discover(c.name));
  else if (ats === 'none') return;

  let error = null;
  const fetchJobs = async () => addDetails(jobs ?? await sources[ats](slug), details);
  if (ats && ats !== 'none') {
    try {
      saveJobs(db, c.name, await fetchJobs());
    } catch (e) {
      error = e.message; // keep the old jobs if a fetch fails
      if (guess && ats === guess[0] && slug === guess[1]) {
        const found = await discover(c.name); // a guess failed: fall back to detection
        if (found.ats && found.ats !== 'none') {
          ({ ats, slug, jobs } = found);
          try { saveJobs(db, c.name, await fetchJobs()); error = null; } catch (e2) { error = e2.message; }
        } else if (found.ats === 'none') {
          ats = 'none'; slug = null;
        }
      }
    }
  }
  db.prepare('UPDATE companies SET ats=?, slug=?, checked_at=?, error=? WHERE name=?')
    .run(ats, slug, Date.now(), error, c.name);
}

let running = false;
export const status = { running: false, done: 0, total: 0, finishedAt: null };

export async function scan(db, concurrency = 8, limit = -1) {
  if (running) return; // never overlap two scans
  running = true;
  // Oldest first. Skip companies with no supported board until their weekly retry.
  const queue = db.prepare(`SELECT * FROM companies
    WHERE ats IS NULL OR ats<>'none' OR checked_at < ? ORDER BY checked_at LIMIT ?`).all(Date.now() - 7 * DAY, limit);
  Object.assign(status, { running: true, done: 0, total: queue.length });
  events.emit('status');
  try {
    await Promise.all(Array.from({ length: concurrency }, async () => {
      while (queue.length) {
        const c = queue.shift();
        try { await scanCompany(db, c); } catch (e) { console.error(c.name, e.message); }
        status.done++;
        events.emit('status');
      }
    }));
  } finally {
    running = false;
    Object.assign(status, { running: false, finishedAt: Date.now() });
    events.emit('status');
  }
}
