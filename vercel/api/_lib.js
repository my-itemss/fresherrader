import { createHash, timingSafeEqual } from 'node:crypto';
import { openDb, ensureSchema } from '../db.js';

let ready;
export function getDb() {
  ready ??= (async () => { const db = openDb(); await ensureSchema(db); return db; })().catch(e => { ready = null; throw e; });
  return ready;
}
export function json(res, body, code = 200, headers = {}) {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}
const digest = t => createHash('sha256').update(t).digest();
const same = (a, b) => timingSafeEqual(digest(a), digest(b));

// Password for people (Basic login). The scheduler may instead send "Bearer CRON_SECRET".
export function guard(req, res, { cron = false } = {}) {
  const password = process.env.APP_PASSWORD;
  if (!password) {
    if (!process.env.VERCEL) return true; // local testing only
    res.statusCode = 500;
    res.end('Set APP_PASSWORD in the Vercel project settings.');
    return false;
  }
  const auth = req.headers.authorization || '';
  const person = auth.startsWith('Basic ') && same(Buffer.from(auth.slice(6), 'base64').toString().replace(/^[^:]*:/, ''), password);
  const scheduler = cron && process.env.CRON_SECRET && same(auth, `Bearer ${process.env.CRON_SECRET}`);
  if (person || scheduler) return true;
  res.statusCode = 401;
  res.setHeader('www-authenticate', 'Basic realm="Job tracker"');
  res.end('Password required');
  return false;
}

// Reads a JSON request body, whether or not the platform has already parsed it.
export async function readJson(req, limit = 5 * 1024 * 1024) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > limit) throw new Error('Request too large'); chunks.push(c); }
  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
}
