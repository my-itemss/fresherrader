// FresherRadar, all on your computer: scans career sites, lists jobs, holds your resume and fit scores,
// and runs the apply helper. Everything listens on localhost only. Open http://localhost:4777
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { exec } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 4777;
const DATA = process.env.HELPER_DATA || join(HERE, 'data');
mkdirSync(DATA, { recursive: true });
process.env.HELPER_DATA = DATA;
process.chdir(HERE); // a relative file: URL works the same on Windows, Mac and Linux
process.env.TURSO_DATABASE_URL ||= 'file:' + (process.env.HELPER_DATA ? join(DATA, 'jobs.db').replace(/\\/g, '/') : 'data/jobs.db'); // one SQLite file, no URL to set up
delete process.env.APP_PASSWORD; // local only

const { getDb } = await import('./api/_lib.js');
const { runScan } = await import('./scanner.js');
const { autoQueueSweep } = await import('./queue.js');
const { getProfile, bumpRev } = await import('./db.js');
const E = await import('./engine.js');
E.cfg.siteUrl = `http://127.0.0.1:${PORT}`;

const hostOk = h => [`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(h || '');
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
const readBody = req => new Promise(r => { let b = ''; req.on('data', c => { b += c; if (b.length > 1e5) req.destroy(); }); req.on('end', () => { try { r(JSON.parse(b || '{}')); } catch { r({}); } }); });
const view = () => ({ ...E.S, siteUrl: E.cfg.siteUrl, pauseSeconds: E.cfg.pauseSeconds, workers: E.cfg.workers, autoStart: E.cfg.autoStart, maxWorkers: E.MAX_WORKERS });

createServer(async (req, res) => {
  if (!hostOk(req.headers.host)) return send(res, 403, { error: 'forbidden' }); // blocks DNS-rebinding
  const path = new URL(req.url, 'http://x').pathname;
  try {
    if (path === '/apply') return send(res, 200, req.method === 'HEAD' ? '' : readFileSync(join(HERE, 'apply.html')), 'text/html; charset=utf-8');
    if (path.startsWith('/helper/')) {
      if (req.method === 'GET' && path === '/helper/state') return send(res, 200, view());
      if (req.method === 'GET' && path === '/helper/shot.png') { const s = E.shotOf(new URL(req.url, 'http://x').searchParams.get('id')); return s ? send(res, 200, s, 'image/png') : send(res, 404, ''); }
      if (req.method !== 'POST' || req.headers['x-helper'] !== '1') return send(res, 403, { error: 'forbidden' }); // CSRF guard
      const b = await readBody(req);
      switch (path) {
        case '/helper/config': E.saveConfig({ pauseSeconds: b.pauseSeconds, workers: b.workers, autoStart: b.autoStart }); return send(res, 200, view());
        case '/helper/refresh': await E.refresh(); return send(res, 200, view());
        case '/helper/start': E.start(); return send(res, 200, { ok: true });
        case '/helper/stop': E.stop(); return send(res, 200, { ok: true });
        case '/helper/decide': return send(res, 200, { ok: E.decision(b.id, b.status) });
        case '/helper/focus': await E.focusBrowser(b.id); return send(res, 200, { ok: true });
      }
      return send(res, 404, { error: 'not found' });
    }
    if (path === '/' && req.method !== 'POST') return send(res, 200, req.method === 'HEAD' ? '' : readFileSync(join(HERE, 'index.html')), 'text/html; charset=utf-8');
    const name = /^\/api\/[a-z]+$/.test(path) ? path.slice(5) : null;
    if (!name || !existsSync(join(HERE, 'api', name + '.js'))) return send(res, 404, 'not found', 'text/plain');
    (await import(pathToFileURL(join(HERE, 'api', name + '.js')))).default(req, res);
  } catch (e) { send(res, 500, { error: e.message }); }
}).listen(PORT, '127.0.0.1', () => {
  const url = `http://localhost:${PORT}`;
  console.log(`FresherRadar is running: ${url}`);
  if (!process.env.NO_OPEN) exec(process.platform === 'win32' ? `start ${url}` : process.platform === 'darwin' ? `open ${url}` : `xdg-open ${url}`, () => {});
  E.refresh();
});

// Housekeeping that runs while the app is open.
(async () => { // a job left as "ready" by a previous session has no tab any more: put it back in the queue
  try { const db = await getDb(); await db.execute("UPDATE jobs SET apply_status='queued' WHERE apply_status='ready'"); await bumpRev(db); } catch (e) { console.error(e.message); }
})();
const loop = async () => {
  try {
    const db = await getDb();
    if (!process.env.NO_SCAN) await runScan(db, 1);
    await autoQueueSweep(db, await getProfile(db));
  } catch (e) { console.error('scan:', e.message); }
};
loop(); setInterval(loop, 60000);
setInterval(async () => { // "Prepare automatically": start a run whenever jobs are waiting. You still approve each one.
  if (!E.cfg.autoStart || E.isRunning()) return;
  await E.refresh();
  if (E.S.connected && !E.S.error && E.S.queue.length && E.S.used < E.S.limit) E.start();
}, 20000);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await E.shutdown(); process.exit(0); });
