import { getDb, guard, json } from './_lib.js';
import { all, one, getProfile } from '../db.js';
import { fit } from '../match.js';

const cache = { rev: null, body: '' };
const DAY = 86400000;

export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    const db = await getDb();
    const { value: rev } = await one(db, "SELECT value FROM meta WHERE key='rev'");
    const etag = `"${rev}"`;
    res.setHeader('etag', etag);
    res.setHeader('x-rev', rev);
    res.setHeader('cache-control', 'private, no-cache');
    if (req.headers['if-none-match'] === etag) { res.statusCode = 304; return res.end(); }
    if (cache.rev !== rev) {
      // Open jobs, jobs you saved or applied to, and jobs closed in the last 30 days.
      const rows = await all(db, `SELECT * FROM jobs WHERE open=1 OR saved=1 OR stage<>'' OR closed_at > ?
        ORDER BY first_seen DESC, company`, [Date.now() - 30 * DAY]);
      const profile = await getProfile(db);
      if (profile?.skills?.length || profile?.roles?.length) for (const r of rows) Object.assign(r, fit(r, profile));
      cache.body = JSON.stringify(rows);
      cache.rev = rev;
    }
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(cache.body);
  } catch (e) { json(res, { error: e.message }, 500); }
}
