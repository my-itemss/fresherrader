import { getDb, guard, json } from './_lib.js';
import { bumpRev } from '../db.js';
import { runScan } from '../scanner.js';

export const config = { maxDuration: 60 };
const STAGES = ['', 'Applied', 'Assessment', 'Interview', 'Offer', 'Rejected'];

export default async function handler(req, res) {
  if (!guard(req, res)) return;
  // The custom header stops other websites from changing your data.
  if (req.method !== 'POST' || !req.headers['x-tracker']) return json(res, { error: 'not found' }, 404);
  const q = new URL(req.url, 'http://x').searchParams, job = q.get('url');
  try {
    const db = await getDb();
    switch (q.get('action')) {
      case 'scan': return json(res, { ok: true, ...(await runScan(db, 2, 40)) });
      case 'queue': // add, re-add (after skipped or needs attention) or remove; jobs already applied are left alone
        await db.execute({ sql: "UPDATE jobs SET apply_status = CASE WHEN apply_status IN ('', 'attention', 'skipped') THEN 'queued' WHEN apply_status = 'applied' THEN apply_status ELSE '' END, apply_note='' WHERE url=?", args: [job] });
        break;
      case 'save': await db.execute({ sql: 'UPDATE jobs SET saved = 1 - saved WHERE url=?', args: [job] }); break;
      case 'note': await db.execute({ sql: 'UPDATE jobs SET note=? WHERE url=?', args: [(q.get('note') || '').slice(0, 500), job] }); break;
      case 'stage':
        if (!STAGES.includes(q.get('stage'))) return json(res, { error: 'bad stage' }, 400);
        await db.execute({ sql: 'UPDATE jobs SET stage=? WHERE url=?', args: [q.get('stage'), job] });
        break;
      default: return json(res, { error: 'not found' }, 404);
    }
    await bumpRev(db);
    json(res, { ok: true });
  } catch (e) { json(res, { error: e.message }, 500); }
}
