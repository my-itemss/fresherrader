import { getDb, guard, json } from './_lib.js';
import { all } from '../db.js';

export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    const m = Object.fromEntries((await all(await getDb(), 'SELECT key, value FROM meta')).map(r => [r.key, r.value]));
    json(res, { rev: m.rev, auto: m.auto, total: m.total, checked: m.checked, finishedAt: m.finished_at || null }, 200, { 'cache-control': 'no-store' });
  } catch (e) { json(res, { error: e.message }, 500); }
}
