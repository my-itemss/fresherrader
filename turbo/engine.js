// The apply engine. Opens queued jobs in a visible browser, fills the form, attaches your resume,
// then WAITS for your decision. It has no code path that clicks Submit: the human does that.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILL_RULES, fillForm } from './fill.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const HERE = dirname(fileURLToPath(import.meta.url));
const DATA = process.env.HELPER_DATA || join(HERE, 'data');
mkdirSync(DATA, { recursive: true });
export const MAX_WORKERS = 8; // more than this trips bot defences and is more forms than a person can check
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cfgFile = join(DATA, 'config.json'), stateFile = join(DATA, 'daily.json');
const readJson = (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } };
const today = () => new Date().toISOString().slice(0, 10);

export const cfg = { siteUrl: '', password: '', pauseSeconds: 5, workers: 3, autoStart: false, ...readJson(cfgFile, {}) };
cfg.password = ''; // local app: no site password needed
export const saveConfig = patch => {
  if (patch.siteUrl != null) cfg.siteUrl = String(patch.siteUrl).trim().replace(/\/+$/, '');
  if (patch.password != null && patch.password !== '') cfg.password = String(patch.password);
  if (patch.pauseSeconds != null) cfg.pauseSeconds = Math.max(0, Math.min(300, Number(patch.pauseSeconds) || 0));
  if (patch.workers != null) cfg.workers = Math.max(1, Math.min(MAX_WORKERS, Math.round(Number(patch.workers)) || 1));
  if (patch.autoStart != null) cfg.autoStart = !!patch.autoStart;
  writeFileSync(cfgFile, JSON.stringify(cfg, null, 2));
};
const opened = () => { const s = readJson(stateFile, {}); return s.date === today() ? s.count : 0; };
const countOne = () => writeFileSync(stateFile, JSON.stringify({ date: today(), count: opened() + 1 }));

// What the panel shows. Never contains the password.
export const S = {
  connected: false, error: '', running: false,
  queue: [], items: [], // items = jobs being prepared or waiting for your review, one browser tab each
  limit: 10, used: opened(), profileName: '', hasResume: false,
  history: [], log: [],
};
const shots = new Map(); export const shotOf = id => shots.get(id);
const say = m => { S.log.push({ t: Date.now(), m }); if (S.log.length > 80) S.log.shift(); };

async function call(path, post = false) {
  if (!cfg.siteUrl) throw new Error('Add your site address first.');
  const headers = { ...(post ? { 'x-tracker': '1' } : {}) };
  if (cfg.password) headers.authorization = 'Basic ' + Buffer.from('helper:' + cfg.password).toString('base64');
  let r;
  try { r = await fetch(cfg.siteUrl + path, { method: post ? 'POST' : 'GET', headers, signal: AbortSignal.timeout(30000) }); }
  catch { throw new Error('Cannot reach ' + cfg.siteUrl + '. Check the address and your internet.'); }
  if (r.status === 401) throw new Error('The site rejected the password.');
  if (!r.ok) throw new Error(`The site answered ${r.status} for ${path}.`);
  return r.json();
}
const report = (job, status, note = '') =>
  call(`/api/agent?what=result&status=${status}&url=${encodeURIComponent(job.url)}&note=${encodeURIComponent(note)}`, true);

export async function refresh() {
  try {
    const q = await call('/api/agent?what=queue');
    S.connected = true; S.error = '';
    S.queue = q.jobs || []; S.hasResume = !!q.resume;
    S.limit = q.profile?.dailyLimit || 10; S.used = opened(); S.profileName = q.profile?.name || '';
    if (!q.profile) S.error = 'No profile yet. Upload your resume on the Resume tab first.';
  } catch (e) { S.connected = false; S.error = e.message; }
  return S;
}

const render = (tpl, job, p) => String(tpl || '').replace(/\{(\w+)\}/g, (_, k) =>
  ({ company: job.company, title: job.title, skills: (job.matched || []).slice(0, 4).join(', '), name: p.name }[k] ?? ''));
const formFields = async page => {
  let n = 0;
  for (const f of page.frames()) n += await f.locator('input:visible:not([type=hidden]):not([type=password]), textarea:visible, select:visible').count().catch(() => 0);
  return n;
};
// Job pages often show the description first with an "Apply" link: open it (never a submit button).
async function openForm(page) {
  if ((await formFields(page)) >= 3) return;
  const opener = page.locator('a:visible, button:visible, [role=button]:visible').filter({ hasText: /^\s*apply/i }).first();
  if (!(await opener.count())) return;
  if ((await opener.evaluate(e => e.type).catch(() => '')) === 'submit') return;
  await opener.click({ timeout: 5000 }).catch(() => {});
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  await sleep(2000);
}
async function attachResume(page, file) {
  for (const f of page.frames()) {
    const idx = await f.evaluate(() => {
      const score = e => { const t = ((e.closest('div, fieldset, li, label')?.textContent || '') + e.name + e.id + (e.getAttribute('aria-label') || '')).toLowerCase(); return /resume|\bcv\b/.test(t) ? 2 : /cover/.test(t) ? -1 : 0; };
      let best = -1, at = -1;
      [...document.querySelectorAll('input[type=file]')].forEach((e, i) => { const s = score(e); if (s > best) { best = s; at = i; } });
      return best >= 0 ? at : -1;
    }).catch(() => -1);
    if (idx >= 0) { await f.locator('input[type=file]').nth(idx).setInputFiles(file); return true; }
  }
  return false;
}

let ctx = null;
async function browser() {
  if (ctx) { try { await ctx.pages(); return ctx; } catch { ctx = null; } }
  try { ctx = await chromium.launchPersistentContext(join(DATA, 'browser'), { headless: !!process.env.HEADLESS, viewport: { width: 1280, height: 900 } }); }
  catch (e) {
    if (/Executable doesn't exist|playwright install/i.test(e.message)) throw new Error("The helper's browser is not installed yet. Close the app, run  npm run setup  once, then start it again.");
    if (/already in use|ProcessSingleton|user data directory/i.test(e.message)) throw new Error('The helper browser is already open. Close its window (or any leftover one) and try again.');
    throw new Error('Could not open the browser: ' + e.message.split('\n')[0]);
  }
  ctx.on('close', () => { ctx = null; });
  return ctx;
}

// ---- run control: a small pool of workers ------------------------------------------
// Each worker prepares one form in its own tab, then waits for YOUR decision before taking the next job.
// So at most `workers` forms are ever open and waiting, and nothing is submitted without you.
let stopFlag = false, running = false;
const waiters = new Map(); // id -> resolve(status)
const pages = new Map();   // id -> Page
export const isRunning = () => running;

export function decision(id, status) {
  if (!['applied', 'skipped', 'attention'].includes(status)) return false;
  const w = waiters.get(id); if (!w) return false;
  w(status); return true;
}
export async function focusBrowser(id) { await pages.get(id)?.bringToFront().catch(() => {}); }
export function stop() { stopFlag = true; for (const w of [...waiters.values()]) w('__stop'); }

async function handle(job, profile, resumeFile, n) {
  const id = job.url;
  const v = { id, job, state: 'preparing', step: 'Opening the page', steps: [], filled: [], missing: [], attached: null, login: false, fields: 0, shotV: 0, n };
  S.items.push(v);
  const step = t => { v.step = t; v.steps.push(t); say(`${job.company}: ${t}`); };
  let page;
  try {
    const c = await browser();
    page = await c.newPage(); pages.set(id, page);
    step('Opening the page');
    await page.goto(job.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await sleep(2000);
    step('Looking for the application form');
    await openForm(page);
    step('Filling fields from your profile');
    const values = { ...profile.answers, ...profile, cover: render(profile.coverTemplate, job, profile), currentCompany: profile.currentCompany || '' };
    for (const f of page.frames()) {
      const r = await f.evaluate(fillForm, { values, rules: FILL_RULES }).catch(() => null);
      if (r) { v.filled.push(...r.filled); v.missing.push(...r.missing); v.fields += r.fieldCount; v.login ||= r.loginWall; }
    }
    v.missing = [...new Set(v.missing)];
    step(resumeFile ? 'Attaching your resume' : 'No resume on file');
    v.attached = resumeFile ? await attachResume(page, resumeFile) : false;
    const buf = await page.screenshot({ fullPage: false }).catch(() => null);
    if (buf) { shots.set(id, buf); v.shotV++; }
    let note = v.missing.slice(0, 3).join('; ');
    await report(job, 'ready', note ? 'Needs: ' + note : '').catch(() => {});
    v.state = 'ready'; step('Ready: review the tab and submit it yourself');
    const status = process.env.DECISION || await new Promise(res => { waiters.set(id, res); });
    waiters.delete(id);
    if (status === '__stop') { await report(job, 'queued').catch(() => {}); say(`${job.company}: stopped, still in your queue`); return false; }
    if (status === 'attention' && !note) note = v.login ? 'Login needed' : !v.fields ? 'No form found' : '';
    await report(job, status, note);
    S.history.unshift({ company: job.company, title: job.title, status, t: Date.now() });
    S.history.length = Math.min(S.history.length, 30);
    say(`${job.company}: saved as ${status}`);
  } catch (e) {
    say(`Problem on ${job.company}: ${e.message}`);
    await report(job, 'attention', e.message.slice(0, 120)).catch(() => {});
    S.history.unshift({ company: job.company, title: job.title, status: 'attention', t: Date.now() });
  } finally {
    waiters.delete(id); pages.delete(id); shots.delete(id);
    S.items = S.items.filter(x => x.id !== id);
    await page?.close().catch(() => {});
  }
  return true;
}

export async function start() {
  if (running) return;
  running = true; stopFlag = false; S.running = true; S.error = '';
  try {
    await refresh();
    if (!S.connected || S.error) return;
    if (!S.queue.length) { say('The queue is empty.'); return; }
    const left = S.limit - opened();
    if (left <= 0) { say(`Daily limit of ${S.limit} reached. Raise it on the Resume tab, or continue tomorrow.`); return; }
    await browser(); // fail early with a clear message instead of failing every job
    const q = await call('/api/agent?what=queue');
    let resumeFile = null;
    if (q.resume) {
      const r = await call('/api/agent?what=resume');
      resumeFile = join(DATA, r.name.replace(/[^\w.-]/g, '_'));
      writeFileSync(resumeFile, Buffer.from(r.data, 'base64'));
    }
    const todo = q.jobs.slice(0, left);
    const W = Math.min(cfg.workers, todo.length);
    say(`Preparing ${todo.length} job${todo.length > 1 ? 's' : ''} with ${W} worker${W > 1 ? 's' : ''}`);
    let next = 0;
    const worker = async w => {
      await sleep(w * 3000); // stagger the starts
      while (!stopFlag) {
        const i = next++; if (i >= todo.length) return;
        countOne(); S.used = opened();
        const ok = await handle(todo[i], q.profile, resumeFile, todo.length);
        if (!ok || stopFlag) return;
        if (cfg.pauseSeconds) await sleep(cfg.pauseSeconds * 1000);
      }
    };
    await Promise.all(Array.from({ length: W }, (_, w) => worker(w)));
    say(stopFlag ? 'Stopped.' : 'Run finished.');
  } catch (e) { S.error = e.message; say(e.message); }
  finally { running = false; S.running = false; await refresh(); }
}
export async function shutdown() { await ctx?.close().catch(() => {}); }
