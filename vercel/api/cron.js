import { getDb, guard, json } from './_lib.js';
import { runScan } from '../scanner.js';

export const config = { maxDuration: 60 };

// Called by a scheduler. ?interval=5 means "I call this every 5 minutes".
export default async function handler(req, res) {
  if (!guard(req, res, { cron: true })) return;
  try {
    const interval = Math.min(10, Math.max(1, Number(new URL(req.url, 'http://x').searchParams.get('interval')) || 1));
    json(res, await runScan(await getDb(), interval));
  } catch (e) { json(res, { error: e.message }, 500); }
}
