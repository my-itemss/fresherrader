// Safety check: the helper must never contain a code path that submits a form.
import { readFileSync } from 'node:fs';
const src = ['engine.js', 'fill.js'].map(f => readFileSync(f, 'utf8')).join('\n');
const bad = [/\.submit\s*\(/, /requestSubmit/, /type\s*=\s*['"]?submit['"]?\]?\s*['"]?\)?\.click/, /press\(\s*['"]Enter/];
const hits = bad.filter(r => r.test(src));
if (hits.length) { console.error('FAIL: possible submit path', hits); process.exit(1); }
const clicks = [...src.matchAll(/\.click\(/g)].length;
console.log(`ok: no submit path found (${clicks} click calls: the Apply opener and radio answers)`);
