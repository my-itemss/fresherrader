import http from 'node:http';
import zlib from 'node:zlib';
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { openDb } from './db.js';
import { scan, status, events } from './scanner.js';

const DB_FILE = process.env.DB_FILE || 'jobs.db';
const db = openDb(DB_FILE);
const PASSWORD = process.env.APP_PASSWORD;
const HOST = process.env.HOST || '127.0.0.1';
const PORT = process.env.PORT || 3000;
// Never go public without a password.
if (HOST !== '127.0.0.1' && !PASSWORD) {
  console.error('Set APP_PASSWORD before using a public HOST.');
  process.exit(1);
}
const digest = text => createHash('sha256').update(text).digest();
const allowed = req => {
  if (!PASSWORD) return true;
  const given = Buffer.from((req.headers.authorization || '').replace(/^Basic /, ''), 'base64').toString();
  return timingSafeEqual(digest(given.slice(given.indexOf(':') + 1)), digest(PASSWORD));
};
const page = readFileSync(new URL('./index.html', import.meta.url));

const send = (res, body, code = 200, headers = {}) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
};

// ---- live updates -------------------------------------------------------
let rev = 1; // changes whenever the jobs data changes
const clients = new Set();
let pendingAdded = [], timer = null;

const message = (added = [], addedCount = added.length) => {
  const counts = db.prepare("SELECT count(*) total, coalesce(sum(ats IS NOT NULL AND ats<>'none'), 0) auto FROM companies").get();
  return `data: ${JSON.stringify({ rev, status, ...counts, added: added.slice(0, 20), addedCount })}\n\n`;
};
// Send at most one update per second, however busy the scan is.
function push(added = []) {
  pendingAdded.push(...added);
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    const msg = message(pendingAdded, pendingAdded.length);
    pendingAdded = [];
    for (const res of clients) res.write(msg);
  }, 1000);
}
events.on('jobs', added => { rev++; push(added); });
events.on('status', () => push());
const changed = () => { rev++; push(); };
setInterval(() => { for (const res of clients) res.write(': ping\n\n'); }, 25000).unref();

// The job list is compressed once per change, not once per request.
const cache = { rev: 0, gz: null };
function jobsGz() {
  if (cache.rev !== rev) {
    const r = rev;
    cache.gz = zlib.gzipSync(JSON.stringify(db.prepare('SELECT * FROM jobs ORDER BY first_seen DESC, company').all()));
    cache.rev = r;
  }
  return cache.gz;
}

http.createServer((req, res) => {
  if (!allowed(req)) {
    res.writeHead(401, { 'www-authenticate': 'Basic realm="Job tracker"' });
    return res.end('Password required');
  }
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(page);
  }
  if (url.pathname === '/api/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    res.write(message());
    clients.add(res);
    return req.on('close', () => clients.delete(res));
  }
  if (url.pathname === '/api/jobs') {
    // Jobs are never deleted. Closed postings are shown in the Closed tab.
    const gz = jobsGz(), etag = `"${cache.rev}"`;
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, { etag, 'x-rev': cache.rev }); return res.end(); }
    const headers = { 'content-type': 'application/json; charset=utf-8', etag, 'x-rev': cache.rev, 'cache-control': 'no-cache' };
    if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      res.writeHead(200, { ...headers, 'content-encoding': 'gzip' });
      return res.end(gz);
    }
    res.writeHead(200, headers);
    return res.end(zlib.gunzipSync(gz));
  }
  if (url.pathname === '/api/companies') {
    return send(res, { companies: db.prepare('SELECT * FROM companies ORDER BY name').all() });
  }
  // Custom header blocks other websites from changing your data.
  if (req.method === 'POST' && req.headers['x-tracker']) {
    const job = url.searchParams.get('url');
    if (url.pathname === '/api/scan') { run(); return send(res, { ok: true }); }
    if (url.pathname === '/api/save') {
      db.prepare('UPDATE jobs SET saved = 1 - saved WHERE url=?').run(job);
      changed();
      return send(res, { ok: true });
    }
    if (url.pathname === '/api/note') {
      db.prepare('UPDATE jobs SET note=? WHERE url=?').run((url.searchParams.get('note') || '').slice(0, 500), job);
      changed();
      return send(res, { ok: true });
    }
    const stage = url.searchParams.get('stage');
    if (url.pathname === '/api/stage' && ['', 'Applied', 'Assessment', 'Interview', 'Offer', 'Rejected'].includes(stage)) {
      db.prepare('UPDATE jobs SET stage=? WHERE url=?').run(stage, job);
      changed();
      return send(res, { ok: true });
    }
  }
  send(res, { error: 'not found' }, 404);
}).listen(PORT, HOST, () => console.log(`Open http://localhost:${PORT}`));

// Every minute, check the tenth of companies that waited longest,
// so each is rechecked about every 10 minutes.
const run = () => {
  const { n } = db.prepare("SELECT count(*) n FROM companies WHERE ats IS NULL OR ats<>'none'").get();
  scan(db, 8, Math.max(20, Math.ceil(n / 10))).catch(console.error);
};

// One copy of the database per day, in the backups folder next to it.
const backup = () => {
  try {
    const dir = join(dirname(DB_FILE), 'backups');
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `jobs-${new Date().toISOString().slice(0, 10)}.db`);
    if (!existsSync(file)) db.prepare('VACUUM INTO ?').run(file);
  } catch (e) {
    console.error('Backup failed:', e.message);
  }
};
backup();
run();
setInterval(run, 60 * 1000);
setInterval(backup, 60 * 60 * 1000);
