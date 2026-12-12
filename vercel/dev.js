// Runs the same handlers locally, with a SQLite file. Usage: npm run dev
import http from 'node:http';
import { existsSync } from 'node:fs';
import { getDb } from './api/_lib.js';
import { runScan } from './scanner.js';

const PORT = process.env.PORT || 3000;
http.createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  const name = path === '/' ? 'index' : /^\/api\/[a-z]+$/.test(path) ? path.slice(5) : null;
  if (!name || name.startsWith('_') || !existsSync(new URL(`./api/${name}.js`, import.meta.url))) { res.statusCode = 404; return res.end('not found'); }
  (await import(`./api/${name}.js`)).default(req, res);
}).listen(PORT, '127.0.0.1', () => console.log(`Open http://localhost:${PORT}`));

if (!process.env.NO_SCAN) { // stands in for the scheduler
  const tick = async () => { try { await runScan(await getDb(), 1); } catch (e) { console.error(e.message); } };
  tick();
  setInterval(tick, 60000);
}
