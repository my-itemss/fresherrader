import test from 'node:test';
import assert from 'node:assert/strict';
import { classify } from './filter.js';
import { openDb } from './db.js';
import { scan, saveJobs } from './scanner.js';

const job = (title, description = '', location = 'Bengaluru') => ({ title, description, location, url: 'https://x.test/' + title });

test('filter', () => {
  assert.equal(classify(job('SDE 1')), 'strong');
  assert.equal(classify(job('Software Engineer', '0-1 years of experience')), 'strong');
  assert.equal(classify(job('Software Engineer')), 'check');
  assert.equal(classify(job('Software Engineer', '3+ years of experience')), null);
  assert.equal(classify(job('Senior Software Engineer')), null);
  assert.equal(classify(job('SDE II')), null);
  assert.equal(classify(job('SDE 1', '', 'London')), null);
});

test('save, close and full scan with a fake network', async () => {
  const db = openDb(':memory:');
  saveJobs(db, 'Acme', [job('SDE 1')]);
  saveJobs(db, 'Acme', []);
  assert.equal(db.prepare('SELECT open FROM jobs').get().open, 0);

  globalThis.fetch = async url => String(url).includes('greenhouse.io/v1/boards/postman/')
    ? Response.json({ jobs: [{ id: 1, title: 'SDE 1', absolute_url: 'https://x.test/p', content: '', location: { name: 'Bangalore' } }] })
    : new Response('', { status: 404 });
  await scan(db);
  assert.equal(db.prepare("SELECT count(*) n FROM jobs WHERE company='Postman' AND open=1").get().n, 1);
});

test('saveJobs reports what changed', () => {
  const db = openDb(':memory:');
  assert.equal(saveJobs(db, 'Acme', [job('SDE 1')]).added.length, 1);
  const same = saveJobs(db, 'Acme', [job('SDE 1')]);
  assert.equal(same.added.length, 0);
  assert.equal(same.changed, false);
  assert.equal(saveJobs(db, 'Acme', []).changed, true);
});
