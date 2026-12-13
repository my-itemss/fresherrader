import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classify } from './filter.js';
import { openDb, ensureSchema, all, one } from './db.js';
import { saveJobs, scanBatch } from './scanner.js';
import { guard } from './api/_lib.js';
import { readFileSync as rf } from 'node:fs';
import { extractSkills } from './skills.js';
import { fit, guessRoles } from './match.js';
import { resumeText, parseResume } from './parse.js';
import { clean, DEFAULTS } from './api/profile.js';

const job = (title, description = '', location = 'Bengaluru') => ({ title, description, location, url: 'https://x.test/' + title });
const freshDb = async () => { const db = openDb('file:' + join(mkdtempSync(join(tmpdir(), 'jt-')), 't.db')); await ensureSchema(db); return db; };

test('filter', () => {
  assert.equal(classify(job('SDE 1')), 'strong');
  assert.equal(classify(job('Software Engineer')), 'check');
  assert.equal(classify(job('Software Engineer', '3+ years of experience')), null);
  assert.equal(classify(job('Senior Software Engineer')), null);
  assert.equal(classify(job('SDE 1', '', 'London')), null);
});

test('schema is created once and companies are loaded', async () => {
  const db = await freshDb();
  await ensureSchema(db); // running twice must be harmless
  assert.ok((await one(db, 'SELECT count(*) n FROM companies')).n > 700);
  assert.equal((await one(db, "SELECT value FROM meta WHERE key='total'")).value, (await one(db, 'SELECT count(*) n FROM companies')).n);
});

test('saveJobs writes only what changed', async () => {
  const db = await freshDb();
  assert.equal((await saveJobs(db, 'Acme', [job('SDE 1'), job('SDE 1')])).added.length, 1); // duplicates collapse
  const same = await saveJobs(db, 'Acme', [job('SDE 1')]);
  assert.deepEqual([same.added.length, same.changed], [0, false]);
  assert.equal((await saveJobs(db, 'Acme', [])).changed, true);
  assert.equal((await one(db, 'SELECT open FROM jobs')).open, 0);
  assert.equal((await saveJobs(db, 'Acme', [job('SDE 1')])).changed, true); // reopened
  assert.equal((await one(db, 'SELECT open, closed_at FROM jobs')).closed_at, 0);
});

test('a scan finds jobs, bumps the version, and cannot overlap itself', async () => {
  const db = await freshDb();
  globalThis.fetch = async url => String(url).includes('greenhouse.io/v1/boards/postman/')
    ? Response.json({ jobs: [{ id: 1, title: 'SDE 1', absolute_url: 'https://x.test/p', content: '', location: { name: 'Bangalore' } }] })
    : new Response('', { status: 404 });
  const before = (await one(db, "SELECT value FROM meta WHERE key='rev'")).value;
  const [a, b] = await Promise.all([scanBatch(db, { limit: 800, seconds: 30 }), scanBatch(db, { limit: 800, seconds: 30 })]);
  assert.equal([a, b].filter(r => r.skipped).length, 1);
  assert.equal((await one(db, "SELECT count(*) n FROM jobs WHERE company='Postman' AND open=1")).n, 1);
  assert.ok((await one(db, "SELECT value FROM meta WHERE key='rev'")).value > before);
  assert.equal((await one(db, "SELECT value FROM meta WHERE key='lock'")).value, 0);
});

test('password rules', () => {
  const res = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; }, end() {} });
  const basic = pw => ({ headers: { authorization: 'Basic ' + Buffer.from('me:' + pw).toString('base64') } });
  process.env.APP_PASSWORD = 'secret'; process.env.CRON_SECRET = 'cronkey';
  assert.equal(guard(basic('secret'), res()), true);
  assert.equal(guard(basic('wrong'), res()), false);
  assert.equal(guard({ headers: {} }, res()), false);
  assert.equal(guard({ headers: { authorization: 'Bearer cronkey' } }, res(), { cron: true }), true);
  assert.equal(guard({ headers: { authorization: 'Bearer cronkey' } }, res()), false); // scheduler key works only on /api/cron
  process.env.VERCEL = '1'; delete process.env.APP_PASSWORD;
  assert.equal(guard({ headers: {} }, res()), false); // never open on Vercel without a password
  delete process.env.VERCEL;
});

test('bundled page matches index.html', async () => {
  assert.equal((await import('./api/_page.js')).default, readFileSync(new URL('./index.html', import.meta.url), 'utf8'));
});

test('skills are found as whole words only', () => {
  const s = extractSkills('Java, JavaScript, MySQL, Node.js and C++; not javascripty. Also .NET and CI/CD.');
  for (const x of ['Java', 'JavaScript', 'MySQL', 'Node.js', 'C++', '.NET', 'CI/CD']) assert.ok(s.includes(x), x);
  assert.ok(!extractSkills('I like javascripty things and nosql').includes('SQL'));
  assert.ok(!extractSkills('mysql only').includes('SQL')); // MySQL is not SQL
});

test('job fit rewards matching skills, role and city', () => {
  const profile = { skills: ['Java', 'Spring', 'MySQL', 'Docker'], roles: ['backend'], cities: ['Pune'] };
  const good = fit({ title: 'Backend Developer', location: 'Pune, India', match: 'strong', skills: 'Java,Spring,MySQL' }, profile);
  const weak = fit({ title: 'Frontend Developer', location: 'Chennai, India', match: 'check', skills: 'React,CSS,Angular' }, profile);
  assert.ok(good.fit >= 90 && weak.fit < 40, `${good.fit} vs ${weak.fit}`);
  assert.deepEqual(good.matched, ['Java', 'Spring', 'MySQL']);
  assert.deepEqual(weak.missing, ['React', 'CSS', 'Angular']);
  assert.equal(fit({ title: 'Software Engineer', location: 'Pune', match: 'check', skills: '' }, profile).partial, true);
  assert.ok(guessRoles(['React', 'HTML', 'Java', 'Spring']).includes('fullstack'));
});

test('resume parsing reads a PDF and a DOCX', async () => {
  for (const [file, name, email] of [['/tmp/resume.pdf', 'Aarav Sharma', 'aarav.sharma@example.com'], ['/tmp/resume.docx', 'Priya Nair', 'priya@example.com']]) {
    let buf; try { buf = rf(file); } catch { continue; } // sample files exist only where they were generated
    const r = parseResume(await resumeText(buf, file));
    assert.equal(r.name, name); assert.equal(r.email, email); assert.ok(r.skills.length >= 5);
  }
  await assert.rejects(resumeText(Buffer.from('MZ binary'), 'x.exe'), /PDF, DOCX or TXT/);
});

test('profile input is cleaned', () => {
  const p = clean({ name: 'A'.repeat(900), autoQueue: 55, dailyLimit: 9999, skills: ['x', 5, null], evil: 'x', answers: { workAuth: 'No', hack: 'y' } });
  assert.equal(p.name.length, 300); assert.equal(p.autoQueue, 0); assert.equal(p.dailyLimit, 50);
  assert.equal(p.evil, undefined); assert.equal(p.answers.hack, undefined); assert.equal(p.answers.workAuth, 'No');
  assert.deepEqual(clean({}).answers, DEFAULTS.answers);
});

test('scans store job skills and can queue strong matches for review', async () => {
  const db = await freshDb();
  const profile = { skills: ['Java', 'Spring'], roles: ['backend'], cities: [], autoQueue: 70 };
  const withSkills = { ...job('SDE 1 Backend'), description: '<p>We use Java and Spring Boot daily.</p>' };
  const r = await saveJobs(db, 'Acme', [withSkills, job('Software Engineer')], Date.now(), profile);
  assert.equal(r.added.length, 2);
  const row = await one(db, "SELECT skills, apply_status FROM jobs WHERE title='SDE 1 Backend'");
  assert.equal(row.skills, 'Java,Spring');
  assert.equal(row.apply_status, 'queued');
  assert.equal((await one(db, "SELECT apply_status FROM jobs WHERE title='Software Engineer'")).apply_status, ''); // 'check' matches are never auto-queued
});

import { autoQueueSweep } from './queue.js';
test('auto-queue sweep queues strong, high-fit jobs found before the resume was uploaded', async () => {
  const db = openDb('file::memory:'); await ensureSchema(db);
  const now = Date.now();
  await db.batch([
    { sql: "INSERT INTO jobs(url,company,title,location,match,first_seen,last_seen,skills) VALUES('u1','A','SDE 1 Backend','Bengaluru, India','strong',?,?,'java,spring')", args: [now, now] },
    { sql: "INSERT INTO jobs(url,company,title,location,match,first_seen,last_seen,skills) VALUES('u2','B','Marketing Intern','Pune, India','check',?,?,'')", args: [now, now] },
  ], 'write');
  const profile = { autoQueue: 60, skills: ['java', 'spring'], roles: ['backend'], cities: [], years: 0 };
  assert.equal(await autoQueueSweep(db, profile), 1);
  assert.equal(await autoQueueSweep(db, profile), 0); // already queued, not repeated
  assert.equal(await autoQueueSweep(db, { ...profile, autoQueue: 0 }), 0); // off means off
});
