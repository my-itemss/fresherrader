import { getDb, guard, json } from './_lib.js';
import { all, one, getProfile, bumpRev } from '../db.js';
import { fit } from '../match.js';

// Used by the helper program on your own computer (agent/). It can read the queue and
// the resume, and report back. It can never submit anything for you.
export const config = { maxDuration: 30 };
const RESULTS = ['ready', 'applied', 'skipped', 'attention', 'queued'];

export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    const db = await getDb();
    const q = new URL(req.url, 'http://x').searchParams;
    if (req.method === 'GET' && q.get('what') === 'queue') {
      const p = await getProfile(db);
      if (!p) return json(res, { profile: null, jobs: [] });
      const rows = await all(db, "SELECT url, company, title, location, match, skills FROM jobs WHERE apply_status='queued' AND open=1 ORDER BY first_seen DESC LIMIT 50");
      const { skills, roles, cities, autoQueue, resumeName, ...contact } = p;
      return json(res, { profile: contact, resume: resumeName || null,
        jobs: rows.map(r => { const f = fit(r, p); return { url: r.url, company: r.company, title: r.title, location: r.location, fit: f.fit, matched: f.matched }; }) },
      200, { 'cache-control': 'no-store' });
    }
    if (req.method === 'GET' && q.get('what') === 'resume') {
      const row = await one(db, 'SELECT resume_name, resume_b64 FROM profile WHERE id=1');
      if (!row?.resume_b64) return json(res, { error: 'No resume uploaded' }, 404);
      return json(res, { name: row.resume_name, data: row.resume_b64 }, 200, { 'cache-control': 'no-store' });
    }
    if (req.method === 'POST' && req.headers['x-tracker'] && q.get('what') === 'result') {
      const status = q.get('status');
      if (!RESULTS.includes(status)) return json(res, { error: 'bad status' }, 400);
      await db.execute({ sql: "UPDATE jobs SET apply_status=?, apply_note=?, stage=CASE WHEN ?='applied' AND stage='' THEN 'Applied' ELSE stage END WHERE url=?",
        args: [status, (q.get('note') || '').slice(0, 500), status, q.get('url')] });
      await bumpRev(db);
      return json(res, { ok: true });
    }
    json(res, { error: 'not found' }, 404);
  } catch (e) { json(res, { error: e.message }, 500); }
}
