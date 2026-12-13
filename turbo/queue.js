import { all, bumpRev } from './db.js';
import { fit } from './match.js';

// Queues every open strong match that scores above the person's threshold and is not handled yet.
// Runs when the profile changes and every minute, so jobs found BEFORE the resume was uploaded are included.
// Queued only means "prepare it for me": a human still reviews and submits each one.
export async function autoQueueSweep(db, profile) {
  if (!profile?.autoQueue) return 0;
  const rows = await all(db, "SELECT url, title, location, match, skills FROM jobs WHERE open=1 AND match='strong' AND apply_status=''");
  const urls = rows.filter(r => fit(r, profile).fit >= profile.autoQueue).map(r => r.url);
  if (!urls.length) return 0;
  await db.batch(urls.map(u => ({ sql: "UPDATE jobs SET apply_status='queued' WHERE url=? AND apply_status=''", args: [u] })), 'write');
  await bumpRev(db);
  return urls.length;
}
