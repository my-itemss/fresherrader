import { getDb, guard, json, readJson } from './_lib.js';
import { getProfile, one, bumpRev } from '../db.js';
import { autoQueueSweep } from '../queue.js';
import { resumeText, parseResume, MAX_BYTES } from '../parse.js';

export const config = { maxDuration: 30 };

export const DEFAULTS = {
  name: '', firstName: '', lastName: '', email: '', phone: '', location: '', linkedin: '', github: '', portfolio: '', years: 0,
  skills: [], roles: [], cities: [], autoQueue: 70, dailyLimit: 10,
  answers: { workAuth: 'Yes', sponsorship: 'No', relocate: 'Yes', noticePeriod: 'Immediate', currentCtc: '', expectedCtc: '', source: 'Company website' },
  coverTemplate: "Hi {company} team,\n\nI'm applying for the {title} role. My background in {skills} matches what you are looking for, and I would love to contribute.\n\nThank you for your time,\n{name}",
};
const str = (v, n = 300) => String(v ?? '').slice(0, n);
const list = (v, n = 60) => (Array.isArray(v) ? v : []).map(x => str(x, 40)).filter(Boolean).slice(0, n);

// Only known fields are accepted, with limits, so a bad request cannot store junk.
export function clean(p, base = DEFAULTS) {
  const a = { ...base.answers, ...(p.answers || {}) };
  return {
    ...Object.fromEntries(['name', 'firstName', 'lastName', 'email', 'phone', 'location', 'linkedin', 'github', 'portfolio'].map(k => [k, str(p[k] ?? base[k])])),
    years: Math.max(0, Math.min(40, Number(p.years ?? base.years) || 0)),
    skills: list(p.skills ?? base.skills), roles: list(p.roles ?? base.roles, 10), cities: list(p.cities ?? base.cities, 10),
    autoQueue: [0, 60, 70, 80, 90].includes(Number(p.autoQueue ?? base.autoQueue)) ? Number(p.autoQueue ?? base.autoQueue) : 0,
    dailyLimit: Math.max(1, Math.min(50, Number(p.dailyLimit ?? base.dailyLimit) || 10)),
    answers: Object.fromEntries(Object.keys(DEFAULTS.answers).map(k => [k, str(a[k], 100)])),
    coverTemplate: str(p.coverTemplate ?? base.coverTemplate, 2000),
  };
}

export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    const db = await getDb();
    if (req.method === 'GET') {
      const profile = await getProfile(db);
      const file = await one(db, 'SELECT resume_name, length(resume_b64) n FROM profile WHERE id=1');
      return json(res, { profile, resume: file?.resume_name ? { name: file.resume_name, bytes: Math.round(file.n * 0.75) } : null }, 200, { 'cache-control': 'no-store' });
    }
    if (req.method !== 'POST' || !req.headers['x-tracker']) return json(res, { error: 'not found' }, 404);
    const action = new URL(req.url, 'http://x').searchParams.get('action');
    const old = (await getProfile(db)) || DEFAULTS;
    const body = await readJson(req);
    if (action === 'resume') {
      const buffer = Buffer.from(String(body.data || ''), 'base64');
      if (!buffer.length || buffer.length > MAX_BYTES) return json(res, { error: 'Resume must be under 3 MB.' }, 400);
      const parsed = parseResume(await resumeText(buffer, str(body.name, 100)));
      // A new upload refreshes what was read from the resume. Your answers and preferences stay.
      const next = clean({ ...old, ...parsed, cities: old.cities, portfolio: old.portfolio }, DEFAULTS);
      await db.execute({ sql: `INSERT INTO profile(id,data,resume_name,resume_b64) VALUES(1,?,?,?)
        ON CONFLICT(id) DO UPDATE SET data=excluded.data, resume_name=excluded.resume_name, resume_b64=excluded.resume_b64`,
        args: [JSON.stringify(next), str(body.name, 100) || 'resume', buffer.toString('base64')] });
      const queued = await autoQueueSweep(db, next);
      await bumpRev(db);
      return json(res, { ok: true, profile: next, queued });
    }
    if (action === 'save') {
      const next = clean(body, old);
      await db.execute({ sql: `INSERT INTO profile(id,data) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data`, args: [JSON.stringify(next)] });
      const queued = await autoQueueSweep(db, next);
      await bumpRev(db);
      return json(res, { ok: true, profile: next, queued });
    }
    json(res, { error: 'not found' }, 404);
  } catch (e) { json(res, { error: e.message }, e.message.startsWith('Please upload') ? 400 : 500); }
}
