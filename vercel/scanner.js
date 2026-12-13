import { sources, discover, addDetails, OVERRIDES, GUESSES } from './sources.js';
import { classify } from './filter.js';
import { all, getProfile } from './db.js';
import { extractSkills } from './skills.js';
import { fit } from './match.js';
import { stripHtml } from './filter.js';

const details = new Map();
const DAY = 86400000;

// Writes only what changed. Turso's free plan has a monthly write allowance,
// so unchanged jobs are never rewritten.
export async function saveJobs(db, company, jobs, now = Date.now(), profile = null) {
  const known = new Map((await all(db, 'SELECT url, open, title, location, match, skills FROM jobs WHERE company=?', [company])).map(r => [r.url, r]));
  const matched = new Map();
  for (const j of jobs) {
    const match = classify(j);
    if (match && j.url) matched.set(j.url, [j, match]);
  }
  const stmts = [], added = [];
  let changed = false;
  for (const [url, r] of known) {
    if (r.open && !matched.has(url)) { stmts.push({ sql: 'UPDATE jobs SET open=0, closed_at=? WHERE url=?', args: [now, url] }); changed = true; }
  }
  for (const [url, [j, match]] of matched) {
    const old = known.get(url);
    const skills = extractSkills(stripHtml(j.description)).join(',');
    if (!old) {
      added.push({ company, title: j.title, location: j.location, url });
      // Optional: queue strong matches above the person's chosen fit score. A human still confirms each one.
      const queue = profile?.autoQueue && match === 'strong' && fit({ title: j.title, location: j.location, match, skills }, profile).fit >= profile.autoQueue;
      stmts.push({ sql: 'INSERT INTO jobs(url,company,title,location,match,first_seen,last_seen,skills,apply_status) VALUES(?,?,?,?,?,?,?,?,?)', args: [url, company, j.title, j.location, match, now, now, skills, queue ? 'queued' : ''] });
    } else if (!old.open || old.title !== j.title || old.location !== j.location || old.match !== match || (skills && old.skills !== skills)) {
      stmts.push({ sql: 'UPDATE jobs SET title=?, location=?, match=?, last_seen=?, open=1, closed_at=0, skills=CASE WHEN ?<>\'\' THEN ? ELSE skills END WHERE url=?', args: [j.title, j.location, match, now, skills, skills, url] });
      changed = true;
    }
  }
  if (stmts.length) await db.batch(stmts, 'write');
  return { added, changed };
}

// Returns true if any job appeared, changed or closed.
async function scanCompany(db, c, profile) {
  let { ats, slug } = c, jobs = null, any = false;
  const fixed = OVERRIDES[c.name], guess = GUESSES[c.name];
  if (fixed) [ats, slug] = fixed;
  else if (guess && !ats) [ats, slug] = guess;
  else if (!ats || (ats === 'none' && Date.now() - c.checked_at > 7 * DAY)) ({ ats, slug, jobs } = await discover(c.name));
  else if (ats === 'none') return false;

  let error = null;
  const save = async () => {
    const r = await saveJobs(db, c.name, await addDetails(jobs ?? await sources[ats](slug), details), Date.now(), profile);
    if (r.added.length || r.changed) any = true;
  };
  if (ats && ats !== 'none') {
    try {
      await save();
    } catch (e) {
      error = e.message; // keep the old jobs if a fetch fails
      if (guess && ats === guess[0] && slug === guess[1]) {
        const found = await discover(c.name);
        if (found.ats && found.ats !== 'none') {
          ({ ats, slug, jobs } = found);
          try { await save(); error = null; } catch (e2) { error = e2.message; }
        } else if (found.ats === 'none') { ats = 'none'; slug = null; }
      }
    }
  }
  await db.execute({ sql: 'UPDATE companies SET ats=?, slug=?, checked_at=?, error=? WHERE name=?', args: [ats, slug, Date.now(), error, c.name] });
  return any;
}

// Only one scan may run at a time, even across separate serverless instances.
async function acquire(db, seconds) {
  const now = Date.now();
  const r = await db.execute({ sql: "UPDATE meta SET value=? WHERE key='lock' AND value<?", args: [now + seconds * 1000, now] });
  return r.rowsAffected === 1;
}

export async function scanBatch(db, { limit = 75, seconds = 45, concurrency = 8 } = {}) {
  if (!(await acquire(db, seconds + 20))) return { skipped: true };
  try {
    const deadline = Date.now() + seconds * 1000;
    const profile = await getProfile(db);
    // Oldest first. Skip companies with no supported board until their weekly retry.
    const queue = await all(db, `SELECT * FROM companies
      WHERE ats IS NULL OR ats<>'none' OR checked_at < ? ORDER BY checked_at LIMIT ?`, [Date.now() - 7 * DAY, limit]);
    let done = 0, changed = false;
    await Promise.all(Array.from({ length: concurrency }, async () => {
      while (queue.length && Date.now() < deadline) {
        try { if (await scanCompany(db, queue.shift(), profile)) changed = true; } catch (e) { console.error(e.message); }
        done++;
      }
    }));
    await db.batch([
      { sql: "UPDATE meta SET value=? WHERE key='finished_at'", args: [Date.now()] },
      { sql: "UPDATE meta SET value=? WHERE key='checked'", args: [done] },
      "UPDATE meta SET value=(SELECT count(*) FROM companies WHERE ats IS NOT NULL AND ats<>'none') WHERE key='auto'",
      ...(changed ? ["UPDATE meta SET value = value + 1 WHERE key='rev'"] : []),
    ], 'write');
    return { done, changed };
  } finally {
    await db.execute("UPDATE meta SET value=0 WHERE key='lock'");
  }
}

// interval = how often this is called, in minutes. Every company is rechecked about every 10 minutes.
export async function runScan(db, interval = 1, seconds = 45) {
  const [{ n }] = await all(db, "SELECT count(*) n FROM companies WHERE ats IS NULL OR ats<>'none'");
  return scanBatch(db, { limit: Math.max(20, Math.ceil(n * interval / 10)), seconds });
}
