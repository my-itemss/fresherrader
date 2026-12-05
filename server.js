import http from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { openDb } from './db.js';
import { scan, status } from './scanner.js';

const db = openDb(process.env.DB_FILE || 'jobs.db');
const PASSWORD = process.env.APP_PASSWORD;
const HOST = process.env.HOST || '127.0.0.1';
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
const PORT = process.env.PORT || 3000;
const page = new URL('./index.html', import.meta.url);

const send = (res, body, type = 'application/json', code = 200) => {
  res.writeHead(code, { 'content-type': `${type}; charset=utf-8` });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};

http.createServer((req, res) => {
  if (!allowed(req)) {
    res.writeHead(401, { 'www-authenticate': 'Basic realm="Job tracker"' });
    return res.end('Password required');
  }
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/') return send(res, readFileSync(page), 'text/html');
  if (url.pathname === '/api/jobs') {
    // Closed postings stay visible if you saved or applied to them.
    return send(res, db.prepare("SELECT * FROM jobs WHERE open=1 OR saved=1 OR stage<>'' ORDER BY first_seen DESC, company").all());
  }
  if (url.pathname === '/api/companies') {
    return send(res, { status, companies: db.prepare('SELECT * FROM companies ORDER BY name').all() });
  }
  // Custom header blocks other websites from changing your data.
  if (req.method === 'POST' && req.headers['x-tracker']) {
    const job = url.searchParams.get('url');
    if (url.pathname === '/api/save') {
      db.prepare('UPDATE jobs SET saved = 1 - saved WHERE url=?').run(job);
      return send(res, { ok: true });
    }
    if (url.pathname === '/api/note') {
      db.prepare('UPDATE jobs SET note=? WHERE url=?').run((url.searchParams.get('note') || '').slice(0, 500), job);
      return send(res, { ok: true });
    }
    const stage = url.searchParams.get('stage');
    if (url.pathname === '/api/stage' && ['', 'Applied', 'Assessment', 'Interview', 'Offer', 'Rejected'].includes(stage)) {
      db.prepare('UPDATE jobs SET stage=? WHERE url=?').run(stage, job);
      return send(res, { ok: true });
    }
  }
  send(res, { error: 'not found' }, 'application/json', 404);
}).listen(PORT, HOST, () => console.log(`Open http://localhost:${PORT}`));

const run = () => scan(db).catch(console.error);
run();
setInterval(run, 10 * 60 * 1000);
