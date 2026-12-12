// Usage: npm run check -- "Company name"
import { sources, discover, addDetails, OVERRIDES, GUESSES } from './sources.js';
import { classify } from './filter.js';

const name = process.argv.slice(2).join(' ');
if (!name) { console.log('Usage: npm run check -- "Company name"'); process.exit(1); }
let [ats, slug] = OVERRIDES[name] || GUESSES[name] || [];
let jobs;
try {
  if (!ats) ({ ats, slug, jobs } = await discover(name));
  if (!ats) { console.log('Could not tell: the network may be blocked or rate-limited. Try again.'); process.exit(1); }
  if (ats === 'none') { console.log(`No supported job board found for ${name}. It will show as manual.`); process.exit(0); }
  jobs = await addDetails(jobs ?? await sources[ats](slug), new Map());
} catch (e) {
  console.log(`FAILED (${ats} / ${slug}): ${e.message}`);
  process.exit(1);
}
const hits = jobs.map(j => ({ j, m: classify(j) })).filter(x => x.m);
console.log(`${name}: ${jobs.length} jobs fetched via ${ats} / ${slug}, ${hits.length} match SDE1 in India.`);
for (const { j, m } of hits.slice(0, 10)) console.log(`  [${m}] ${j.title} | ${j.location} | ${j.url}`);
