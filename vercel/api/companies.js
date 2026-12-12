import { getDb, guard, json } from './_lib.js';
import { all } from '../db.js';

export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try { json(res, { companies: await all(await getDb(), 'SELECT * FROM companies ORDER BY name') }); }
  catch (e) { json(res, { error: e.message }, 500); }
}
